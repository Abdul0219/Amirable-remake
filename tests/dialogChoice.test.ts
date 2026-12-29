import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useDialogStore } from '../src/store/dialogStore.ts';

const OPTIONS = [
  { value: 'pay-now', label: 'Pay now' },
  { value: 'ledger', label: 'Add to guest ledger' }
];

test('openChoice resolves with the selected option value', async () => {
  const pending = useDialogStore.getState().openChoice({
    title: 'Outstanding balance',
    message: 'Guest owes money',
    options: OPTIONS
  });
  assert.equal(useDialogStore.getState().request?.kind, 'choice');
  useDialogStore.getState().close('ledger');
  assert.equal(await pending, 'ledger');
  assert.equal(useDialogStore.getState().request, null);
});

test('openChoice resolves null on cancel, close or an unknown option', async () => {
  const a = useDialogStore.getState().openChoice({ title: 'A', message: '', options: OPTIONS });
  useDialogStore.getState().close(null);
  assert.equal(await a, null);

  const b = useDialogStore.getState().openChoice({ title: 'B', message: '', options: OPTIONS });
  useDialogStore.getState().close('bogus');
  assert.equal(await b, null);
});

test('openChoice supersedes a previous pending dialog', async () => {
  const first = useDialogStore.getState().openChoice({ title: 'First', message: '', options: OPTIONS });
  const second = useDialogStore.getState().openChoice({ title: 'Second', message: '', options: OPTIONS });
  assert.equal(await first, null);
  useDialogStore.getState().close('pay-now');
  assert.equal(await second, 'pay-now');
});
