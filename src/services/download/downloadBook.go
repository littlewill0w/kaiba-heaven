package download

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"syscall"
	"time"
	"uuid"

	"github.com/ranon-rat/kaiba-heaven/src/domain/consts"
	"golang.org/x/sync/semaphore"
)

const (
	BooksUrlRoot = "/books/"
	maxBookSize  = 100 << 20 // 100 MB
	bookTimeout  = 5 * time.Minute
)

var (
	ErrNotABook     = errors.New("the link is not a PDF or EPUB")
	ErrBookTooBig   = errors.New("the book is too big")
	ErrBookNotFound = errors.New("the book could not be downloaded")

	semBooks = semaphore.NewWeighted(2)

	bookClient = &http.Client{
		Transport: &http.Transport{
			DialContext: (&net.Dialer{Timeout: 15 * time.Second, Control: onlyPublicAddresses}).DialContext,
		},
	}
)

// onlyPublicAddresses runs right before every connection, including redirects,
// so a link can never reach the server itself or the home network.
func onlyPublicAddresses(_, address string, _ syscall.RawConn) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return err
	}
	if ip := net.ParseIP(host); ip == nil || isBlockedIP(ip) {
		return ErrInvalidSource
	}
	return nil
}

// bookExtension looks at the first bytes of the file, not at its name.
func bookExtension(start []byte) string {
	switch {
	case bytes.Contains(start, []byte("%PDF-")):
		return ".pdf"
	case bytes.HasPrefix(start, []byte("PK\x03\x04")) && bytes.Contains(start, []byte("application/epub+zip")):
		return ".epub"
	default:
		return ""
	}
}

// DownloadBook saves the book behind a link and returns its address on the site.
func DownloadBook(link string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), bookTimeout)
	defer cancel()
	if err := semBooks.Acquire(ctx, 1); err != nil {
		return "", err
	}
	defer semBooks.Release(1)

	source, err := validateSourceURL(ctx, link)
	if err != nil {
		return "", err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, source.String(), nil)
	if err != nil {
		return "", err
	}
	response, err := bookClient.Do(request)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", ErrBookNotFound
	}

		return KeepBook(response.Body)
}

	// KeepBook checks that a file really is a PDF or EPUB, then saves it.
	func KeepBook(content io.Reader) (string, error) {

	// Read one byte past the limit, so a book that is too big can be noticed.
	body := bufio.NewReader(io.LimitReader(content, maxBookSize+1))
	start, _ := body.Peek(1024)
	extension := bookExtension(start)
	if extension == "" {
		return "", ErrNotABook
	}
	return saveBook(body, uuid.NewV7().String()+extension)
}

func saveBook(body io.Reader, name string) (string, error) {
	folder := filepath.Join(consts.DirRoot, BooksUrlRoot)
	if err := os.MkdirAll(folder, 0o750); err != nil {
		return "", err
	}
	filename := filepath.Join(folder, name)
	file, err := os.OpenFile(filename, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o640)
	if err != nil {
		return "", err
	}
	size, err := io.Copy(file, body)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err == nil && size > maxBookSize {
		err = ErrBookTooBig
	}
	if err != nil {
		_ = os.Remove(filename)
		return "", err
	}
	return BooksUrlRoot + name, nil
}

// bookFile matches the address of a saved book, like /books/01a2-cb48.pdf
var bookFile = regexp.MustCompile(`/books/[\w-]+\.(pdf|epub)`)

// BookAddress finds the book's address inside a post, or nothing if there isn't one.
func BookAddress(content string) string {
	return bookFile.FindString(content)
}

// DeleteBook removes a saved book.
func DeleteBook(address string) error {
	if bookFile.FindString(address) != address {
		return ErrNotABook
	}
	return os.Remove(filepath.Join(consts.DirRoot, address))
}