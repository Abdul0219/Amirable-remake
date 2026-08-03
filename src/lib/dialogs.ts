import { useDialogStore } from '../store/dialogStore';

export interface ConfirmDialogOptions {
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
}

export interface PromptDialogOptions extends ConfirmDialogOptions {
  label: string;
  inputType?: 'text' | 'number' | 'password';
  defaultValue?: string;
  placeholder?: string;
}

export function requestConfirm(
  title: string,
  message: string,
  options: ConfirmDialogOptions = {}
): Promise<boolean> {
  return useDialogStore.getState().openConfirm({ title, message, ...options });
}

export function requestPrompt(
  title: string,
  message: string,
  options: PromptDialogOptions
): Promise<string | null> {
  return useDialogStore.getState().openPrompt({ title, message, ...options });
}
