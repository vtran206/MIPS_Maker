# MIPS Maker

MIPS Maker is a browser-based workbench for writing, assembling, and running MIPS32 programs. It includes an assembly editor, a debugger with register and memory views, a console, and a builder for custom assembly languages.

[Open MIPS Maker](https://vtran206.github.io/MIPS_Maker/)

## Run locally

Clone the repository and serve it with Python 3.

```sh
git clone https://github.com/vtran206/MIPS_Maker.git
cd MIPS_Maker
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser. The app runs entirely in `index.html` and needs no build step.

## Assemble, run, and inspect a program

1. Click **New file** in Explorer, type `example.asm`, and press **Enter**.
2. Paste this example into the editor.

   ```mips
   .text
   .globl main
   main:
       li $t0, 6
       li $t1, 7
       mul $a0, $t0, $t1
       li $v0, 1
       syscall
       li $v0, 10
       syscall
   ```

3. Click **Assemble** to check the program, then **Run**. The Console prints `42` and reports exit code `0`.
4. Use the **Execute** view to inspect instruction addresses, machine words, labels, registers, and memory. Click a line number in the editor to set a breakpoint. Use **Reset**, **Step**, and **Step Back** to inspect changes across instructions.

Files, custom languages, and workspace settings are saved in the browser. You can download source files from Explorer and generated MIPS32 assembly from the Execute view. Run exported code in MARS with delayed branching disabled.

## Custom languages

- Choose **Languages → New language** to set operand order, separators, and comment syntax. Use **Import JSON** in that dialog to load a saved language.
- Choose **Create → New instruction** and select a language. You can define an operation, chain two math operations, rename a MIPS instruction, or select a built-in memory or console operation. The form previews the instruction's syntax.
- Browse a language under **Instruction Set → Custom**. To select languages for a single source file, right-click it in Explorer and choose **Properties**.

## Project layout

| File | What to inspect |
|---|---|
| [index.html](index.html) | The HTML and CSS for the workbench, the embedded `ForgeEngine` assembler and simulator, and the browser code that connects the editor and debugger to the engine. |
| [tests/project.test.cjs](tests/project.test.cjs) | The automated tests. They load the engine directly from `index.html` and check programs, error messages, and simulator state. |

## Test results

From the repository root, run the suite with Node.js.

```sh
node --test tests/project.test.cjs
```

The December 13, 2026 run used Node.js `v24.24.0` and the app from commit `f091eed`. **20 tests passed and 0 failed**, covering 10 normal cases and 10 edge cases.

| Test | Case | Scenario | Observed result |
|---|---|---|---|
| 01 | Normal | Multiply 6 by 7 and print the result | Printed `42` and exited with code `0`. |
| 02 | Normal | Sum 1 through 5 in a branch-controlled loop | The sum was `15` and the loop counter reached `0`. |
| 03 | Normal | Load a signed word, then store and reload a second word | Loaded `-7`, stored `0x12345678` as bytes `78 56 34 12`, and reloaded the same word. |
| 04 | Normal | Call a procedure with `jal` and return with `jr` | The procedure incremented `$s0` to `1` and returned to the instruction after the call. |
| 05 | Normal | Read and print a signed integer with custom instructions | Execution waited for input, accepted `-37`, and printed it with a newline. |
| 06 | Normal | Use a destination-last instruction with pipes and a custom comment marker | Adding 5 to `8` wrote `13` to the intended destination. |
| 07 | Normal | Chain multiplication and maximum when the destination is also a source | The destination received `max(3 × 4, 18) = 18`. |
| 08 | Normal | Sum three consecutive memory words with a custom instruction | The words `6`, `4`, and `8` produced `18`. |
| 09 | Normal | Export and reassemble a custom program | The machine words matched and the result was still `13`. |
| 10 | Normal | Step backward over a store and a register write | The store was undone and the register returned to `0`. |
| 11 | Edge | Attempt to write to `$zero` | `$zero` stayed `0`, and copying it returned `0`. |
| 12 | Edge | Load the limits of a signed 16-bit immediate and a value just outside them | Accepted `-32768` and `32767` and rejected `32768`. |
| 13 | Edge | Assemble an unknown mnemonic on line 2 | Reported **Unknown instruction** at line 2. |
| 14 | Edge | Use the invalid register `$bad` | Reported **Invalid operands**. |
| 15 | Edge | Omit a required custom operand | Reported **Expected 2 operands**. |
| 16 | Edge | Branch to an undefined label | Reported **Unknown label**. |
| 17 | Edge | Enable two languages that define the same mnemonic | Reported the ambiguity and named both languages. |
| 18 | Edge | Add 1 to the largest signed 32-bit integer using `addi` | Reported signed arithmetic overflow. |
| 19 | Edge | Pass a zero divisor to a custom divide instruction | Reported division by zero. |
| 20 | Edge | Load a word from `1($sp)` | Reported an unaligned memory address. |

Chromium smoke tests on the same app build passed for Explorer moves and folder renames, Execute breakpoints and Step Back, and importing a JSON language and running its custom instructions.

## Contributors

- **OpenAI Codex** contributed to the workbench, assembler, simulator, and MARS compatibility.
