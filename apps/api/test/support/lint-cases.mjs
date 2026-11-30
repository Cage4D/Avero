// Lints synthetic file contents with the real eslint.config.mjs, in one
// process so the type-aware program is built once. Input (stdin): JSON
// [{ file, text }]; output (stdout): JSON string[][] of "ruleId: message".
import { ESLint } from 'eslint';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const cases = JSON.parse(Buffer.concat(chunks).toString('utf8'));

const eslint = new ESLint({ cwd: process.cwd() });
const hits = [];
for (const { file, text } of cases) {
    const [result] = await eslint.lintText(text, { filePath: file });
    hits.push(result.messages.map((m) => `${m.ruleId}: ${m.message}`));
}
process.stdout.write(JSON.stringify(hits));
