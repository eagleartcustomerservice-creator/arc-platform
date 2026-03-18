export async function putObjectBytes(
  objectStorage: {
    putObjectStream: (key: string, chunks: AsyncIterable<Uint8Array>) => Promise<void>;
  },
  key: string,
  buf: Buffer,
): Promise<void> {
  async function* gen() {
    yield new Uint8Array(buf);
  }

  await objectStorage.putObjectStream(key, gen());
}
