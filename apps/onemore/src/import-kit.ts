import { el, short } from '@onemore/ui/labels';
import { addKit, kitId, parseKit, type Kit } from './wallet.ts';
import './import-kit.css';

const MAX_SIZE = 100_000;

// Parsing only prepares a local preview. Adding the kit and signing are separate actions.
export function kitImport(done: () => void, round?: string, application?: string) {
  const box = el('div', '', 'stack');
  const drop = el('label', '', 'drop-zone');
  const file = el('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  file.setAttribute('aria-label', 'Choose a student kit');
  drop.append(el('strong', 'Choose a student kit'), el('span', 'or drop one JSON file here'), file);

  const pasteOption = el('details', '', 'paste-option');
  const paste = el('textarea');
  paste.placeholder = 'Paste the full kit JSON';
  paste.setAttribute('aria-label', 'Student kit JSON');
  paste.autocomplete = 'off';
  paste.spellcheck = false;
  paste.maxLength = MAX_SIZE;
  pasteOption.append(el('summary', 'Paste kit text instead'), paste);

  const preview = el('div');
  preview.setAttribute('role', 'status');
  const go = el('button', 'Add credential');
  go.disabled = true;
  let ready: Kit | undefined;
  let revision = 0;
  function reset() {
    ready = undefined;
    go.disabled = true;
    preview.replaceChildren();
    preview.className = '';
    return ++revision;
  }
  function error(message: string) {
    preview.className = 'notice bad';
    preview.textContent = message;
  }
  function prepare(text: string) {
    if (!text.trim()) return error('This kit is empty. Choose a JSON file from your issuer.');
    if (text.length > MAX_SIZE) return error('Choose a kit under 100 KB.');
    try {
      const kit = parseKit(text);
      const c = kit.bundle.credential;
      if (round && round !== c.roundId.toLowerCase())
        return error('This kit belongs to another round. Choose the kit for this request.');
      if (application && application !== c.applicationId.toLowerCase())
        return error('This kit is for a different application. Choose the matching receipt.');
      ready = kit;
      go.disabled = false;
      preview.className = 'share';
      preview.replaceChildren(
        el('strong', kit.label + ' · Rank ' + c.rank),
        el(
          'span',
          'Round ' +
            short(c.roundId) +
            ' · ' +
            (kit.testHolderKey ? 'Test key included' : 'Browser wallet needed'),
        ),
      );
    } catch (errorValue) {
      error(
        errorValue instanceof Error && errorValue.message.startsWith('This credential')
          ? errorValue.message
          : 'Could not read a OneMore kit. Check that you have the full file for this contract.',
      );
    }
  }

  async function select(files: FileList) {
    const id = reset();
    paste.value = '';
    pasteOption.open = false;
    const selected = files[0];
    if (!selected || files.length !== 1) return error('Choose one student kit at a time.');
    if (selected.size > MAX_SIZE) return error('Choose a kit under 100 KB.');
    try {
      const text = await selected.text();
      if (id === revision) prepare(text);
    } catch {
      if (id === revision) error('Could not open this file. Choose it again.');
    }
  }
  file.onchange = () => {
    if (file.files?.length) void select(file.files);
    file.value = '';
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add('dragging');
  };
  drop.ondragleave = () => drop.classList.remove('dragging');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('dragging');
    if (e.dataTransfer) void select(e.dataTransfer.files);
  };
  paste.oninput = () => {
    reset();
    if (paste.value.trim()) prepare(paste.value);
  };
  go.onclick = () => {
    if (!ready) return;
    try {
      addKit(ready);
    } catch {
      return error('This browser could not save the kit. Check site storage and try again.');
    }
    try {
      localStorage.setItem('onemore.student.active', kitId(ready));
    } catch {
      /* A newly added kit is also the default when there is no active selection. */
    }
    paste.value = '';
    done();
  };
  box.append(
    drop,
    pasteOption,
    preview,
    el(
      'p',
      'Only use fictional kits. This browser saves the credential and any included test key. Never enter a real wallet key.',
      'hint',
    ),
    go,
  );
  return box;
}
