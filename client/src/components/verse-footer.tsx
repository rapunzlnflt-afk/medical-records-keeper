export const VERSE_TEXT =
  "“Dear friend, I pray that you may enjoy good health and that all may go well with you, even as your soul is getting along well.”";
export const VERSE_REF = "3 John 2";

export function VerseFooter() {
  return (
    <footer
      className="px-6 pt-6 pb-8 text-center"
      data-testid="footer-verse"
    >
      <p className="mx-auto max-w-lg text-[13px] leading-relaxed text-muted-foreground">
        “Dear friend, I pray that you may enjoy good health and that all may go
        well with you, even as your soul is getting along well.”
      </p>
      <p className="mt-1 text-[11px] font-semibold tracking-wide text-muted-foreground">
        3 John 2
      </p>
    </footer>
  );
}
