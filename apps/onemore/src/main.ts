import './style.css';
import './forms.css';
import './navigation.css';
import './theme.css';
import { shell } from './shell.ts';
import { startRouter } from './router.ts';
startRouter(shell());
