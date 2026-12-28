import { renderToString } from 'ink';
import { Coffee } from './components/Coffee.jsx';

export function showCoffee() {
  console.log(renderToString(<Coffee />, { columns: process.stdout.columns }));
}
