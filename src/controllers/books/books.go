package booksC

import (
	"errors"

	"github.com/gofiber/fiber/v3"
	globalsH "github.com/ranon-rat/kaiba-heaven/src/helpers/globals"
	"github.com/ranon-rat/kaiba-heaven/src/middlewares"
	"github.com/ranon-rat/kaiba-heaven/src/services/download"
)

type newBook struct {
	Link string `json:"link"`
}

func Setup(app *fiber.App) {
	app.Post("/books/new", middlewares.SignedUser(), NewBook)
}

// [POST] /books/new
func NewBook(c fiber.Ctx) error {
	var book newBook
	if err := c.Bind().Body(&book); err != nil {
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