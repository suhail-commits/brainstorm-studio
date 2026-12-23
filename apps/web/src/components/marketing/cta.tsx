import Link from "next/link";
import { SHORTENER_VALIDATION } from "@/fixtures/sample";
import { MagneticButton } from "./primitives";

/**
 * How the landing page ends.
 *
 * The working input box used to be right here, which read as generous and was
 * actually a category error: it put a visitor inside the product before they
 * had chosen to be, and it meant the page had no ending -- the story simply
 * dissolved into a form. A landing page has to be able to finish its argument.
 *
 * So this is a door rather than a desk. The same two sentences, the same
 * honesty link to the verdict that says no, and one button that leaves for
 * `/workspace`. The tool is one click away and nowhere in sight, which is the
 * distinction the whole route split exists to make.
 */
export function CallToAction() {
  return (
    <section id="try" className="mx-auto w-full max-w-[76rem] px-6 py-32 lg:px-10 lg:py-44">
      <div className="max-w-[30ch]">
        <p className="text-marker">Your turn</p>
        <h2 className="text-display-2 mt-6 text-balance">Now do yours.</h2>
      </div>

      <p className="mt-8 max-w-[52ch] text-body-lg text-[var(--color-ink-soft)]">
        That verdict cited seven sources and took fourteen seconds. Nothing in it was invented.
      </p>

      <div className="mt-12 flex flex-wrap items-center gap-6">
        <MagneticButton href="/workspace">Check an idea</MagneticButton>
        <span className="text-support text-[var(--color-ink-soft)]">
          No account. No email. Nothing saved unless you share it.
        </span>
      </div>

      <p className="mt-16 max-w-[62ch] text-support text-[var(--color-ink-soft)]">
        It is willing to say the idea does not work. Here is one where it says so:{" "}
        <Link
          href={`/v/${SHORTENER_VALIDATION.id}`}
          className="underline decoration-dotted underline-offset-4 transition-colors hover:text-[var(--accent)]"
        >
          a link shortener with a nicer dashboard
        </Link>
        .
      </p>
    </section>
  );
}
