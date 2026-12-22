const std = @import("std");

pub fn build(b: *std.Build) void {
    const install = b.getInstallStep();
    {
        const typecheck = b.addSystemCommand(&.{ "npx", "tsc", "--pretty" });
        const copy = b.addUpdateSourceFiles();
        copy.addCopyFileToSource(b.path("src/mod.ts"), "out/mod.ts");
        copy.step.dependOn(&typecheck.step);
        install.dependOn(&copy.step);
    }
    {
        const wasm = b.addExecutable(.{
            .name = "memory",
            .root_module = b.createModule(.{
                .root_source_file = b.path("src/mod.zig"),
                .target = b.resolveTargetQuery(.{
                    .cpu_arch = .wasm32,
                    .os_tag = .freestanding,
                }),
                .optimize = .fast,
                .strip = true,
            }),
        });
        wasm.entry = .disabled;
        wasm.rdynamic = true;
        wasm.stack_size = 64 * 1024;
        wasm.initial_memory = 4 * 64 * 1024;
        wasm.max_memory = 2 * 1024 * 1024 * 1024;

        const wasm_opt = b.addSystemCommand(&.{"wasm-opt"});
        wasm_opt.addFileArg(wasm.getEmittedBin());
        wasm_opt.addArgs(&.{ "-O3", "-o" });
        const optimised_wasm = wasm_opt.addOutputFileArg("mod.wasm");

        const write_wasm = b.addUpdateSourceFiles();
        write_wasm.addCopyFileToSource(optimised_wasm, "out/mod.wasm");

        install.dependOn(&write_wasm.step);
    }
}
