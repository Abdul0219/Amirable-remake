import { create } from 'zustand';

export type DialogTone = 'default' | 'danger';

export type ConfirmDialogRequest = {
  kind: 'confirm';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: DialogTone;
  resolve: (value: boolean) => void;
};

export type PromptDialogRequest = {
  kind: 'prompt';
  title: string;
  message: string;
  label: string;
  inputType: 'text' | 'number' | 'password';
  defaultValue: string;
  placeholder?: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: DialogTone;
  resolve: (value: string | null) => void;
};

export type DialogRequest = ConfirmDialogRequest | PromptDialogRequest;

interface DialogState {
  request: DialogRequest | null;
  openConfirm: (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: DialogTone;
  }) => Promise<boolean>;
  openPrompt: (options: {
    title: string;
    message: string;
    label: string;
    inputType?: 'text' | 'number' | 'password';
    defaultValue?: string;
    placeholder?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: DialogTone;
  }) => Promise<string | null>;
  close: (value?: boolean | string | null) => void;
}

export const useDialogStore = create<DialogState>((set, get) => {
  const resolveCurrent = (value: boolean | string | null) => {
    const current = get().request;
    if (!current) return;
    if (current.kind === 'confirm') {
      current.resolve(typeof value === 'boolean' ? value : false);
    } else {
      current.resolve(typeof value === 'string' ? value : null);
    }
  };

  return {
    request: null,
    openConfirm: ({
      title,
      message,
      confirmLabel = 'Confirm',
      cancelLabel = 'Cancel',
      tone = 'default'
    }) => new Promise<boolean>(resolve => {
      resolveCurrent(false);
      set({
        request: {
          kind: 'confirm',
          title,
          message,
          confirmLabel,
          cancelLabel,
          tone,
          resolve
        }
      });
    }),
    openPrompt: ({
      title,
      message,
      label,
      inputType = 'text',
      defaultValue = '',
      placeholder,
      confirmLabel = 'Save',
      cancelLabel = 'Cancel',
      tone = 'default'
    }) => new Promise<string | null>(resolve => {
      resolveCurrent(null);
      set({
        request: {
          kind: 'prompt',
          title,
          message,
          label,
          inputType,
          defaultValue,
          placeholder,
          confirmLabel,
          cancelLabel,
          tone,
          resolve
        }
      });
    }),
    close: value => {
      resolveCurrent(value);
      set({ request: null });
    }
  };
});
