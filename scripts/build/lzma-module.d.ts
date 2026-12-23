// `lzma` ships no types; this covers the one call lzma.ts makes. Not named
// lzma.d.ts: tsconfig globs skip a .d.ts that sits next to a same-named .ts.
declare module "lzma" {
  type DecompressResult = Uint8Array | string
  const lzma: {
    decompress(
      bytes: Uint8Array | number[],
      onFinish: (result: DecompressResult, err?: Error | null) => void,
      onProgress?: (percent: number) => void,
    ): void
  }
  export default lzma
}
