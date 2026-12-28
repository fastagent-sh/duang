import { useEffect } from "react";

/**
 * Whether a request that ends by leaving the page is still to be waited for. The request is done
 * when the browser is told where to go, but the page is not gone until the next one has loaded, which
 * can take a while: a button free again by then can be pressed a second time. So it stays busy until
 * the page is gone. A page the browser keeps and shows again when the person comes back with Back
 * (`pageshow` with `persisted`) is as it was left, so that is when it is free.
 */
export function useBusyUntilLeft(mutation: {
  readonly isPending: boolean;
  readonly isSuccess: boolean;
  reset(): void;
}): boolean {
  const { reset } = mutation;
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [reset]);
  return mutation.isPending || mutation.isSuccess;
}
