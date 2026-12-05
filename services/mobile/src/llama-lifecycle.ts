type StoppableContext = { stopCompletion(): void | Promise<void> };
type ReleasableContext = StoppableContext & { release(): void | Promise<void> };

// llama.rn's native stop can return undefined despite its Promise return type.
export async function stopCompletion(context: StoppableContext): Promise<void> {
  await context.stopCompletion();
}

export async function releaseContext(context: ReleasableContext): Promise<void> {
  try {
    await stopCompletion(context);
  } finally {
    await context.release();
  }
}
