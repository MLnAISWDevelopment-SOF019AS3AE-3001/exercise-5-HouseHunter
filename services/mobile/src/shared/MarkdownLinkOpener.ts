import { messageOf } from "./ErrorMessage";
import { validateMarkdownLink } from "./MarkdownLinkValidator";

export default class MarkdownLinkOpener {
  constructor(
    private readonly confirm: (url: string, open: () => void) => void,
    private readonly openUrl: (url: string) => Promise<unknown>,
    private readonly showError: (message: string) => void,
  ) {}

  open(value: string) {
    let url: string;
    try {
      url = validateMarkdownLink(value);
    } catch (error) {
      this.showError(messageOf(error));
      return;
    }
    this.confirm(url, () => {
      void this.openUrl(url).catch((error: unknown) => this.showError(messageOf(error)));
    });
  }
}
