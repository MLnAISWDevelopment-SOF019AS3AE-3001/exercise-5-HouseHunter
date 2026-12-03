import Link from "next/link";

export default function HomePage() {
  return (
    <section className="bg-card space-y-6 rounded-3xl border p-8 shadow-sm md:p-12">
      <div className="space-y-3">
        <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
          Wine quality agent
        </h1>
        <p className="text-muted-foreground text-lg">
          This agent answers from the same wine notes as Exercise 2, and it can
          call the quality model deployed in Exercise 3. The mode chooses which
          of those it is offered. The agent decides whether to use them.
        </p>
      </div>
      <p className="text-muted-foreground">
        Notes can cite the library. Estimate can return a quality number from
        the deployed model. Both can do each. Model alone has neither, so the
        answer is what the chat model already knows.
      </p>
      <Link
        href="/chat"
        className="bg-primary text-primary-foreground inline-flex h-12 items-center rounded-md px-6 text-base font-medium"
      >
        Open the chat
      </Link>
    </section>
  );
}
