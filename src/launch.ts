// Start both downloads together. Audio must never delay or gate the app.
if (document.querySelector<HTMLElement>(".sv-boot")?.dataset.opening) {
  void import("./opening").catch(() => {});
}
void import("./main");
