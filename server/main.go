// Server Antre.
package main

import (
	"cmp"
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/Ravelino-R/Antre/server/internal/web"
)

func main() {
	var asal []string
	for _, a := range strings.Split(os.Getenv("ASAL"), ",") {
		if a = strings.TrimSpace(a); a != "" {
			asal = append(asal, a)
		}
	}

	berhenti := make(chan struct{})
	// Tanpa WriteTimeout, karena akan memutus sambungan SSE.
	server := &http.Server{
		Addr:              ":" + cmp.Or(os.Getenv("PORT"), "8080"),
		Handler:           web.Baru(web.Pilihan{AsalDiizinkan: asal, Berhenti: berhenti}),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	server.RegisterOnShutdown(func() { close(berhenti) })

	sinyal, lepas := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer lepas()
	go func() {
		log.Printf("mendengarkan di %s", server.Addr)
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	<-sinyal.Done()

	batas, batal := context.WithTimeout(context.Background(), 10*time.Second)
	defer batal()
	if err := server.Shutdown(batas); err != nil {
		log.Printf("gagal berhenti dengan rapi: %v", err)
	}
}
