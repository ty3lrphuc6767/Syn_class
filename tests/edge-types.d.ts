// Type stubs only for offline validation; Deno runtime resolves original remote modules.
declare module 'https://esm.sh/@supabase/supabase-js@2' {
  export function createClient(url: string, key: string, options?: unknown): any;
}
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(fn: (req: Request) => Response | Promise<Response>): void;
};
