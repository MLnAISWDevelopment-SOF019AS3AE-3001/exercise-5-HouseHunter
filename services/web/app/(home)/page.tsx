import Link from "next/link";

export default function HomePage() {
  return (
    <section className="bg-card space-y-6 rounded-3xl border p-8 shadow-sm md:p-12">
      <div className="space-y-3">
        <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
          Helsinki Housing Hunter
        </h1>
        <p className="text-muted-foreground text-lg">
          Ask the agent to estimate Helsinki housing prices using the deployed
          prediction model. It needs a year, postal code, and housing type.
        </p>
      </div>
      <p className="text-muted-foreground">
        Choose Price estimate to use the model-backed service. Estimates are
        prices per square metre, not total property prices. Model alone is
        available for comparison and must not invent an estimate.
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
