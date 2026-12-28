/**
 * Try the new UI while it is being built: npm run dev:new -- [name] [js|ts]
 * Goes away once create-fs-cli itself opens the new UI.
 */
import { runUI } from '../src/ui/ink/run.jsx';

if (!process.stdin.isTTY) {
  console.error('dev:new needs a terminal with a keyboard.');
  process.exit(1);
}
const [projectName, language] = process.argv.slice(2);
const result = await runUI({ given: { projectName, language } });
if (result.status === 'interrupted') process.exit(130);
console.log('\nAnswers (nothing is created yet):', result.answers);
