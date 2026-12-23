/**
 * A WebAssembly heap allocator and a loader for WebAssembly dynamic libraries.
 *
 * The allocator is Zig's `WasmAllocator`, compiled to Wasm. Libraries loaded
 * with {@linkcode instantiateStreaming} share its {@linkcode memory}, heap and
 * stack, so pointers can be passed between them and JavaScript without copying.
 *
 * @example Copy bytes int Wasm memory.
 * ```ts
 * import { alloc, free, memory } from "@doctor/memory";
 *
 * const textEncoder = new TextEncoder();
 *
 * function example(input: string): Uint8Array<ArrayBuffer> {
 *  const len = input.length * 3;
 *  const ptr = alloc(len);
 *  if (!ptr) throw new Error("Out of Memory");
 *  try {
 *    const buffer = new Uint8Array(memory.buffer, ptr, len);
 *    const written = textEncoder.encodeInto(input, buffer).written;
 *    // ...pass `ptr` and `written` to a loaded wasm library...
 *    return new Uint8Array(memory.buffer, ptr, len).slice();
 *  } finally {
 *    free(ptr, len);
 *  }
 * }
 * ```
 *
 * @module
 */

interface WasmExport {
  memory: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  alloc(len: number): number;
  free(ptr: number, len: number): void;
}

const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
const wasm = (await WebAssembly
  .instantiateStreaming(fetch(new URL("./mod.wasm", import.meta.url))))
  .instance.exports as unknown as WasmExport;

/**
 * The linear memory shared by the allocator and every loaded wasm library.
 *
 * It may grow during a call to {@linkcode alloc}, detaching the old
 * `ArrayBuffer`, so create a typed array view from `memory.buffer` when you
 * need them instead of keeping it around.
 */
export const memory: WebAssembly.Memory = wasm.memory;
/**
 * Allocates a block of {@linkcode memory}, aligned to 8 bytes.
 *
 * The contents are not guarenteed to be zeroed.
 *
 * @param len Size of the block in bytes.
 * @returns The Address of the block, or `0` if the allocation failed.
 */
export const alloc: (len: number) => number = wasm.alloc;
/**
 * Releases a block returned by {@linkcode alloc}.
 *
 * @param ptr Address of the block.
 * @param len The same size that was passed to {@linkcode alloc}. A different size will corrupt the allocator.
 */
export const free: (ptr: number, len: number) => void = wasm.free;

/**
 * Compiles and instantiates a WebAssembly dynamic library against the shared {@linkcode memory}.
 *
 * The library MUST be position independent and contain a `dylink.0` custom
 * section. Its static data is allocated on the shared heap and zeroed, its
 * function table entries are added to a table shared by all libraries, and its
 * relocations and constructors are run before this function resolves. There is
 * no way to unload a library, so this memory is never released.
 *
 * @typeParam T The expected shape of the library's exports.
 * @param source A response containing the library. It must be served with
 * content type `application/wasm`.
 * @param imports Extra values for the library's `env` import namespace. The
 * names supplied by the loader are `memory`, `alloc`, `free`,
 * `__stack_pointer`, `__memory_base`, `__table_base`,
 * `__indirect_function_table` and take precedence.
 * @returns The library's exports.
 * @throws {Error} if `source` has no `dylink.0` section, or its static data
 * cannot be allocated.
 * @throws {WebAssembly.CompileError} If `source` is not valid WebAssembly.
 * @throws {WebAssembly.LinkError} if an import of the library is not satisfied.
 *
 * @example Load a library that exports `add`
 * ```ts
 * import { instantiateStreaming } from "@doctor/memory";
 *
 * interface WasmExport {
 *  add(a: number, b: number): number;
 * }
 *
 * const lib = await instantiateStreaming<WasmExport>(fetch(new URL("./
 * lib.wasm", import.meta.url)));
 *
 * console.log(lib.add(1, 2));
 * ```
 */
export async function instantiateStreaming<T>(
  source: Response | Promise<Response>,
  imports: Record<string, WebAssembly.ImportValue> = {},
): Promise<T> {
  const module = await WebAssembly.compileStreaming(source);
  const sections = WebAssembly.Module.customSections(module, "dylink.0");
  if (!sections[0]) throw new Error("source is not a dynamic library");

  const bytes = new Uint8Array(sections[0]);
  let i = 0, size = 0, align = 0, tableSize = 0, base = 0;
  while (i < bytes.length) {
    const type = leb(), length = leb(), end = i + length;
    if (type === 1) {
      size = leb();
      align = 2 ** leb();
      tableSize = leb();
    }
    i = end;
  }
  let ptr = 0;
  if (size) {
    ptr = alloc(size + align);
    if (!ptr) throw new Error("Out of Memory");
    base = Math.ceil(ptr / align) * align;
    new Uint8Array(memory.buffer, base, size).fill(0);
  }

  try {
    const { exports } = await WebAssembly.instantiate(module, {
      env: {
        ...imports,
        memory,
        alloc,
        free,
        __stack_pointer: wasm.__stack_pointer,
        __memory_base: new WebAssembly.Global({ value: "i32" }, base),
        __table_base: new WebAssembly
          .Global({ value: "i32" }, table.grow(tableSize)),
        __indirect_function_table: table,
      },
    });
    (exports.__wasm_apply_data_relocs as () => void)?.();
    (exports.__wasm_call_ctors as () => void)?.();
    return exports as unknown as T;
  } catch (error) {
    if (ptr) free(ptr, size + align);
    throw error;
  }

  function leb() {
    let value = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = bytes[i++];
      value |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    return value;
  }
}
