const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const engineSource = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .find(script => script.trimStart().startsWith('const ForgeEngine ='));
assert.ok(engineSource, 'The ForgeEngine script should be embedded in index.html');
const E = Function(engineSource + '\nreturn ForgeEngine;')();

const base = {name:'Base MIPS', order:'first', separator:'comma', comment:'#', rules:[]};

function language(rules, settings = {}) {
  return E.validateLanguage({...base, name:'Test language', ...settings, rules});
}

function assemble(source, dialect = base) {
  const program = E.assemble(source,dialect);
  assert.deepEqual(program.errors,[]);
  return program;
}

function runToHalt(state) {
  for (let steps = 0; !state.halted && steps < 1000; steps++) E.step(state);
  assert.equal(state.halted,true,'Expected the test program to halt within 1,000 steps');
  return state;
}

function run(source, dialect) {
  return runToHalt(E.reset(assemble(source,dialect)));
}

function register(state, name) {
  return state.registers[E.names.indexOf(name)];
}

test('01 normal - print an arithmetic result and exit', () => {
  const state = run(`.text
.globl main
main:
    li $t0, 6
    li $t1, 7
    mul $a0, $t0, $t1
    li $v0, 1
    syscall
    li $v0, 10
    syscall`);
  assert.equal(state.output,'42');
  assert.equal(state.exit,0);
});

test('02 normal - sum 1 through 5 with a loop', () => {
  const state = run(`li $t0, 5
li $s0, 0
loop: addu $s0, $s0, $t0
addiu $t0, $t0, -1
bne $t0, $zero, loop`);
  assert.equal(register(state,'$s0'),15);
  assert.equal(register(state,'$t0'),0);
});

test('03 normal - load and store a word', () => {
  const state = run(`.data
words: .word -7, 0
.text
la $t0, words
lw $t1, 0($t0)
li $t2, 0x12345678
sw $t2, 4($t0)
lw $t3, 4($t0)`);
  assert.equal(register(state,'$t1'),-7);
  assert.equal(register(state,'$t3'),0x12345678);
  const stored = Array.from({length:4},(_,i) => state.mem.get(E.DATA+4+i));
  assert.deepEqual(stored,[0x78,0x56,0x34,0x12]);
});

test('04 normal - call a procedure and return', () => {
  const state = run(`main: jal increment
j done
increment: addiu $s0, $s0, 1
jr $ra
done: nop`);
  assert.equal(register(state,'$s0'),1);
  assert.equal(register(state,'$ra'),E.TEXT+4);
});

test('05 normal - wait for signed input and print it', () => {
  const dialect = language([
    {name:'read_number',builtin:'readInteger'},
    {name:'print_number',builtin:'printIntegerLine'}
  ]);
  const state = E.reset(assemble('read_number $t0\nprint_number $t0',dialect));
  assert.throws(() => E.step(state),E.InputNeeded);
  E.step(state,[-37]);
  assert.equal(runToHalt(state).output,'-37\n');
});

test('06 normal - honor a custom operand order, separator, and comment', () => {
  const dialect = language(
    [{name:'add_five',operation:'add',mode:'fixed',constant:5}],
    {order:'last',separator:'pipe',comment:';'}
  );
  const state = run('li $t1, 8\nadd_five $t1 | $t0 ; add five',dialect);
  assert.equal(register(state,'$t0'),13);
});

test('07 normal - combine multiplication and maximum with an overlapping destination', () => {
  const dialect = language([{
    name:'mulmax',operation:'multiply',mode:'registers',count:2,
    then:{operation:'maximum',mode:'registers',count:2}
  }]);
  const state = run('li $t1, 3\nli $t2, 4\nli $t3, 18\nmulmax $t3, $t1, $t2, $t3',dialect);
  assert.equal(register(state,'$t3'),18);
});

test('08 normal - sum consecutive words with a custom instruction', () => {
  const dialect = language([{name:'sum_words',builtin:'sumWords'}]);
  const state = run(`.data
trays: .word 6, 4, 8, 7, 5
.text
la $t0, trays
li $t1, 3
sum_words $t2, $t0, $t1`,dialect);
  assert.equal(register(state,'$t2'),18);
});

test('09 normal - reassemble generated MIPS32 code', () => {
  const dialect = language([{name:'add_five',operation:'add',mode:'fixed',constant:5}]);
  const program = assemble('li $t1, 8\nadd_five $t0, $t1',dialect);
  const exported = assemble(E.exported(program));
  assert.deepEqual(exported.machine.map(item => item.word),program.machine.map(item => item.word));
  assert.equal(register(runToHalt(E.reset(exported)),'$t0'),13);
});

test('10 normal - step backward over memory and register writes', () => {
  const state = run('li $t0, 42\nsw $t0, 0($sp)');
  const address = register(state,'$sp') >>> 0;
  assert.equal(state.mem.get(address),42);
  assert.equal(E.stepBack(state),true);
  assert.equal(state.mem.has(address),false);
  assert.equal(register(state,'$t0'),42);
  assert.equal(E.stepBack(state),true);
  assert.equal(register(state,'$t0'),0);
});

test('11 edge - discard writes to the zero register', () => {
  const state = run('addiu $zero, $zero, 1\nmove $t0, $zero');
  assert.equal(register(state,'$zero'),0);
  assert.equal(register(state,'$t0'),0);
});

test('12 edge - enforce signed 16-bit immediate bounds', () => {
  const dialect = language([{name:'load_short',builtin:'loadSignedImmediate'}]);
  const state = run('load_short $t0, -32768\nload_short $t1, 32767',dialect);
  assert.equal(register(state,'$t0'),-32768);
  assert.equal(register(state,'$t1'),32767);
  assert.match(E.assemble('load_short $t0, 32768',dialect).errors[0].text,/between -32768 and 32767/);
});

test('13 edge - report an unknown mnemonic on the correct line', () => {
  const {errors} = E.assemble('.text\nunknown_demo_opcode $t0',base);
  assert.equal(errors.length,1);
  assert.equal(errors[0].line,2);
  assert.match(errors[0].text,/Unknown instruction/);
});

test('14 edge - reject an invalid register', () => {
  const {errors} = E.assemble('addu $bad, $t0, $t1',base);
  assert.equal(errors.length,1);
  assert.match(errors[0].text,/Invalid operands/);
});

test('15 edge - reject a missing custom operand', () => {
  const dialect = language([{name:'add_five',operation:'add',mode:'fixed',constant:5}]);
  const {errors} = E.assemble('add_five $t0',dialect);
  assert.equal(errors.length,1);
  assert.match(errors[0].text,/Expected 2 operands/);
});

test('16 edge - reject an undefined branch target', () => {
  const {errors} = E.assemble('beq $zero, $zero, missing_label',base);
  assert.equal(errors.length,1);
  assert.match(errors[0].text,/Unknown label/);
});

test('17 edge - reject conflicting custom mnemonics across active languages', () => {
  const rule = {name:'bump',operation:'add',mode:'fixed',constant:1};
  const left = language([rule],{name:'Left'});
  const right = language([{...rule,constant:2}],{name:'Right'});
  const {errors} = E.assemble('bump $t0, $t1',[left,right]);
  assert.equal(errors.length,1);
  assert.match(errors[0].text,/defined by Left, Right/);
});

test('18 edge - report signed arithmetic overflow', () => {
  const program = assemble('li $t0, 2147483647\naddi $t0, $t0, 1');
  assert.throws(() => runToHalt(E.reset(program)),/overflow/i);
});

test('19 edge - report division by zero in a custom instruction', () => {
  const dialect = language([{name:'divide_checked',operation:'divide',mode:'registers',count:2}]);
  const program = assemble('li $t0, 42\ndivide_checked $t1, $t0, $zero',dialect);
  assert.throws(() => runToHalt(E.reset(program)),/division by zero/i);
});

test('20 edge - report an unaligned word load', () => {
  const program = assemble('lw $t0, 1($sp)');
  assert.throws(() => runToHalt(E.reset(program)),/unaligned memory address/i);
});
