package booksC

import (
	"errors"
	"strconv"
	"time"

	"github.com/go-playground/validator/v10"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	globalsH "github.com/ranon-rat/kaiba-heaven/src/helpers/globals"
	"github.com/ranon-rat/kaiba-heaven/src/middlewares"
	"github.com/ranon-rat/kaiba-heaven/src/services/download"
	"github.com/ranon-rat/kaiba-heaven/src/services/openlibrary"
	
)

var validate = validator.New(validator.WithRequiredStructEnabled())

type newBook struct {
	Link string `json:"link" validate:"required,max=2048"`
}

type lookup struct {
	Title string `query:"title" validate:"required,max=300"`
}

func Setup(app *fiber.App) {
	app.Post("/books/new", middlewares.SignedUser(), NewBook)
	app.Post("/books/upload", middlewares.SignedUser(), UploadBook)
	app.Get("/books/lookup", middlewares.SignedUser(), lookupLimit, LookUp)
}

// lookupLimit lets each person look up 10 books a minute.
var lookupLimit = limiter.New(limiter.Config{
	Max:        10,
	Expiration: time.Minute,
	KeyGenerator: func(c fiber.Ctx) string {
		user, _ := globalsH.GetUser(c)
		return strconv.Itoa(user.ID)
	},
	LimitReached: func(c fiber.Ctx) error {
		return globalsH.ManageErrors(c, fiber.StatusTooManyRequests, "That's a lot of lookups. Wait a minute and try again.", nil)
	},
})

// [POST] /books/new
func NewBook(c fiber.Ctx) error {
	var book newBook
	if err := c.Bind().Body(&book); err != nil {
		return globalsH.ParsingError(c, err)
	}
		if err := validate.Struct(book); err != nil {
		return globalsH.ParsingError(c, err)
	}
	address, err := download.DownloadBook(book.Link)
	switch {
	case errors.Is(err, download.ErrInvalidSource):
		return globalsH.ManageErrors(c, fiber.StatusBadRequest, "That link can't be used. Copy the full link to the file.", err)
	case errors.Is(err, download.ErrNotABook):
		return globalsH.ManageErrors(c, fiber.StatusBadRequest, "That link isn't a PDF or EPUB. Copy the link of the download itself.", err)
	case errors.Is(err, download.ErrBookTooBig):
		return globalsH.ManageErrors(c, fiber.StatusBadRequest, "That book is bigger than 100 MB.", err)
	case err != nil:
		return globalsH.ManageErrors(c, fiber.StatusBadGateway, "The other website didn't send the book. Try another link.", err)
	}
	return c.JSON(fiber.Map{"url": address})
}

// [GET] /books/lookup
func LookUp(c fiber.Ctx) error {
	var search lookup
	if err := c.Bind().Query(&search); err != nil {
		return globalsH.ParsingError(c, err)
	}
	if err := validate.Struct(search); err != nil {
		return globalsH.ParsingError(c, err)
	}
	book, err := openlibrary.Find(c.Context(), search.Title)
	if errors.Is(err, openlibrary.ErrNotFound) {
		return globalsH.ManageErrors(c, fiber.StatusNotFound, "Nothing found for that title. Try the book's real title, or fill in the rest yourself.", nil)
	}
	if err != nil {
		return globalsH.ManageErrors(c, fiber.StatusBadGateway, "Open Library didn't answer. Try again, or fill in the rest yourself.", err)
	}
	return c.JSON(book)
}

// [POST] /books/upload
func UploadBook(c fiber.Ctx) error {
	upload, err := c.FormFile("book")
	if err != nil {
		return globalsH.ManageErrors(c, fiber.StatusBadRequest, "Choose a PDF or EPUB first.", err)
	}
	file, err := upload.Open()
	if err != nil {
		return globalsH.ManageErrors(c, fiber.StatusInternalServerError, "That file couldn't be opened. Try again.", err)
	}
	defer file.Close()

	address, err := download.KeepBook(file)
	if errors.Is(err, download.ErrNotABook) {
		return globalsH.ManageErrors(c, fiber.StatusUnsupportedMediaType, "That file isn't a PDF or EPUB.", nil)
	}
	if err != nil {
		return globalsH.ManageErrors(c, fiber.StatusInternalServerError, "The book couldn't be saved. Try again.", err)
	}
	return c.JSON(fiber.Map{"url": address})
}