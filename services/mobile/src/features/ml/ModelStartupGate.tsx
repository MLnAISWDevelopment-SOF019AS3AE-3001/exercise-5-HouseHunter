import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
};

export function ModelStartupGate({ children }: Props) {
  return children;
}
