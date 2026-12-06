export default class ErrorMessage {
  from(error: unknown): string {
    return error instanceof Error ? error.message : "Something went wrong. Please try again.";
  }
}

const formatter = new ErrorMessage();
export const messageOf = formatter.from.bind(formatter);
