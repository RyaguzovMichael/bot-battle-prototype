/// <reference types="vite/client" />

declare module '*.yml' {
  const content: Record<string, unknown>;
  export default content;
}
