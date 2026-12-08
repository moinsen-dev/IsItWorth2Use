const command = document.querySelector('.install-command code');
const status = document.querySelector('[role=status]');
document.querySelector('.install-command button').onclick = async () => {
  try {
    await navigator.clipboard.writeText(command.textContent);
    status.textContent = 'Copied. Paste the command in Terminal.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(command);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    status.textContent = 'Command selected. Use your keyboard to copy it.';
  }
};
