export interface Backend {
  name: string;
  url: string;
}
export function parseBackends(text?: string): Backend[];
export function order(backends: Backend[], preferred: string | null): Backend[];
export function forward(request: Request, env: { FLAMINGO_BACKENDS?: string; HF_TOKEN?: string }, fetcher?: typeof fetch): Promise<Response>;
