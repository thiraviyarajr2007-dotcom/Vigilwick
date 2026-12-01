import './ui/theme.css';
import { boot } from './ui/app';

const root = document.getElementById('app');
if (root === null) {
  throw new Error('Vigilwick could not find the ledger mount point.');
}
boot(root);
