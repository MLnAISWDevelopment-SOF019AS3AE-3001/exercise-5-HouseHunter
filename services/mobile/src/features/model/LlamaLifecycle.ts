type StoppableContext = { stopCompletion(): void | Promise<void> };
type ReleasableContext = StoppableContext & { release(): void | Promise<void> };

// llama.rn's native stop can return undefined despite its Promise return type.
export default class LlamaLifecycle {
  async stop(context: StoppableContext): Promise<void> {
    await context.stopCompletion();
  }

  async release(context: ReleasableContext): Promise<void> {
    try {
      await this.stop(context);
    } finally {
      await context.release();
    }
  }
}

const lifecycle = new LlamaLifecycle();
export const stopCompletion = lifecycle.stop.bind(lifecycle);
export const releaseContext = lifecycle.release.bind(lifecycle);
