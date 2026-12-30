package openlibrary

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"
	"net/url"
	"strings"
)

const website = "https://openlibrary.org"

var ErrNotFound = errors.New("no book with that title")
var client = &http.Client{Timeout: 10 * time.Second}

// Book is sent back to the page.
type Book struct {
	Title       string `json:"title"`
	Author      string `json:"author"`
	Year        int    `json:"year"`
	Description string `json:"description"`
}

type searchResult struct {
	Docs []struct {
		Key     string   `json:"key"`
		Title   string   `json:"title"`
		Authors []string `json:"author_name"`
		Year    int      `json:"first_publish_year"`
	} `json:"docs"`
}

// ask gets one page from Open Library and fills result with it.
func ask(ctx context.Context, address string, result any) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, website+address, nil)
	if err != nil {
		return err
	}
	request.Header.Set("User-Agent", "cow")

	response, err := client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusOK {
		return errors.New("open library answered " + response.Status)
	}
	return json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(result)
}

// Find looks for a title and returns the closest book.
func Find(ctx context.Context, title string) (Book, error) {
	question := url.Values{}
	question.Set("q", title)
	question.Set("limit", "1")
	question.Set("fields", "key,title,author_name,first_publish_year")

	var found searchResult
	if err := ask(ctx, "/search.json?"+question.Encode(), &found); err != nil {
		return Book{}, err
	}
	if len(found.Docs) == 0 {
		return Book{}, ErrNotFound
	}

	first := found.Docs[0]
	return Book{
		Title:       first.Title,
		Author:      strings.Join(first.Authors, ", "),
		Year:        first.Year,
		Description: describe(ctx, first.Key),
	}, nil
}

// describe gets a book's description, or nothing if there isn't one.
func describe(ctx context.Context, key string) string {
	if !strings.HasPrefix(key, "/works/") {
		return ""
	}
	var work struct {
		Description json.RawMessage `json:"description"`
	}
	if err := ask(ctx, key+".json", &work); err != nil {
		return ""
	}

	// Sometimes it's plain text, and sometimes it's text inside a box.
	var text string
	if json.Unmarshal(work.Description, &text) == nil {
		return shorten(text)
	}
	var box struct {
		Value string `json:"value"`
	}
	_ = json.Unmarshal(work.Description, &box)
	return shorten(box.Value)
}

// shorten cuts text down to 5000 letters, the most our form allows.
func shorten(text string) string {
	letters := []rune(text)
	if len(letters) > 5000 {
		return string(letters[:5000])
	}
	return text
}
