interface WasmExport {
  memory: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  alloc(len: number): number;
  free(ptr: number, len: number): void;
}

const wasm = (await WebAssembly
  .instantiateStreaming(fetch(new URL("./mod.wasm", import.meta.url))))
  .instance.exports as unknown as WasmExport;

export const memory: WebAssembly.Memory = wasm.memory;
export const alloc: (len: number) => number = wasm.alloc;
export const free: (ptr: number, len: number) => void = wasm.free;

const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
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
  if (size) {
    const ptr = alloc(size + align);
    if (!ptr) throw new Error("Out of Memory");
    base = Math.ceil(ptr / align) * align;
    new Uint8Array(memory.buffer, base, size).fill(0);
  }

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
