import * as Dialog from '@radix-ui/react-dialog';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';

/** The join code, large, with a copy button and a QR code of the address players open. */
export function JoinCode({ code }: { code: string }) {
  const { t } = useTranslation();
  const joinUrl = `${window.location.origin}/join?code=${code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t('dmCombat.codeCopied'));
    } catch {
      toast.error(t('dmCombat.copyFailed'));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{t('dmCombat.joinCode')}</span>
      <strong className="font-mono text-3xl tracking-widest text-primary">{code}</strong>
      <Button variant="outline" size="sm" onClick={() => void copy()}>
        {t('dmCombat.copyCode')}
      </Button>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button variant="outline" size="sm">
            {t('dmCombat.showQr')}
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/40" />
          <Dialog.Content className="fixed top-1/2 left-1/2 w-[min(90vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-card p-6 text-center shadow-lg">
            <Dialog.Title className="text-xl text-primary">{t('dmCombat.qrTitle')}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              {t('dmCombat.qrHint')}
            </Dialog.Description>
            <div className="my-4 flex justify-center rounded-md bg-white p-3">
              <QRCodeSVG value={joinUrl} size={224} title={t('dmCombat.qrTitle')} />
            </div>
            <p className="mb-4 text-sm break-all">{joinUrl}</p>
            <Dialog.Close asChild>
              <Button variant="outline">{t('dmCombat.closePanel')}</Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
