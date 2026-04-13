declare module 'marked' {
  export function parse(src: string, options?: object): string | Promise<string>;
  export function parseInline(src: string, options?: object): string | Promise<string>;
  export const marked: {
    parse(src: string, options?: object): string | Promise<string>;
  };
}
