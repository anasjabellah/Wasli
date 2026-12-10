'use client';

import { useEffect, useRef } from 'react';

type GoogleAccounts = {
  accounts: {
    id: {
      initialize: (options: { client_id: string; nonce: string; callback: (response: { credential?: string }) => void }) => void;
      renderButton: (parent: HTMLElement, options: { theme: 'outline'; size: 'large'; text: 'continue_with'; width: number; logo_alignment: 'left' }) => void;
    };
  };
};

let stylePatches = 0;
let originalAppend: typeof Node.prototype.appendChild | null = null;
let originalInsert: typeof Node.prototype.insertBefore | null = null;
let originalAppendNodes: typeof Element.prototype.append | null = null;

function stampGoogleStyle(node: Node, nonce: string) {
  if (!(node instanceof HTMLStyleElement)) return;
  const text = node.textContent ?? '';
  if (!text.includes('nsm7Bb-HzV7m-LgbsSe') && !text.includes('.L6cTce')) return;
  node.nonce = nonce;
}

function applyExistingGoogleStyles(nonce: string) {
  for (const node of document.querySelectorAll('style')) {
    if (!(node instanceof HTMLStyleElement)) continue;
    const text = node.textContent ?? '';
    if (!text.includes('nsm7Bb-HzV7m-LgbsSe')) continue;
    let applied = false;
    try {
      applied = !!node.sheet && node.sheet.cssRules.length > 0;
    } catch {
      applied = false;
    }
    if (node.dataset.gisStyled === 'true' || applied) {
      node.dataset.gisStyled = 'true';
      continue;
    }
    const copy = document.createElement('style');
    copy.nonce = nonce;
    copy.dataset.gisStyled = 'true';
    copy.textContent = text;
    node.dataset.gisStyled = 'true';
    document.head.appendChild(copy);
  }
}

function allowGoogleButtonStyles(nonce: string): () => void {
  if (stylePatches === 0) {
    originalAppend = Node.prototype.appendChild;
    originalInsert = Node.prototype.insertBefore;
    originalAppendNodes = Element.prototype.append;
    const append = originalAppend;
    const insert = originalInsert;
    const appendNodes = originalAppendNodes;
    Node.prototype.appendChild = function appendChild<T extends Node>(node: T): T {
      stampGoogleStyle(node, nonce);
      return append.call(this, node) as T;
    };
    Node.prototype.insertBefore = function insertBefore<T extends Node>(node: T, child: Node | null): T {
      stampGoogleStyle(node, nonce);
      return insert.call(this, node, child) as T;
    };
    Element.prototype.append = function append(...nodes: Array<Node | string>) {
      for (const node of nodes) {
        if (node instanceof Node) stampGoogleStyle(node, nonce);
      }
      appendNodes.apply(this, nodes);
    };
  }
  stylePatches += 1;
  return () => {
    stylePatches -= 1;
    if (stylePatches > 0 || !originalAppend || !originalInsert || !originalAppendNodes) return;
    Node.prototype.appendChild = originalAppend;
    Node.prototype.insertBefore = originalInsert;
    Element.prototype.append = originalAppendNodes;
    originalAppend = null;
    originalInsert = null;
    originalAppendNodes = null;
  };
}

export function GoogleSignInButton({
  label,
  unavailable,
  onCredential,
  onError,
}: {
  label: string;
  unavailable: string;
  onCredential: (credential: string, nonce: string) => void;
  onError: () => void;
}) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const slot = useRef<HTMLDivElement>(null);
  const credentialRef = useRef(onCredential);
  const errorRef = useRef(onError);
  credentialRef.current = onCredential;
  errorRef.current = onError;

  useEffect(() => {
    if (!clientId || !slot.current) return undefined;
    const pageNonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    const restore = pageNonce ? allowGoogleButtonStyles(pageNonce) : undefined;
    if (pageNonce) applyExistingGoogleStyles(pageNonce);
    const nonce = crypto.randomUUID();
    sessionStorage.setItem('wasli.google.nonce', nonce);
    let googleApi: GoogleAccounts | undefined;
    const paint = () => {
      const parent = slot.current;
      if (!googleApi || !parent) return;
      const available = Math.floor(parent.clientWidth);
      const width = Math.min(400, Math.max(200, available || 320));
      if (parent.dataset.buttonWidth === String(width) && parent.querySelector('[role="button"]')) return;
      parent.dataset.buttonWidth = String(width);
      parent.replaceChildren();
      parent.removeAttribute('aria-label');
      googleApi.accounts.id.renderButton(parent, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        width,
        logo_alignment: 'left',
      });
    };
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const google = (window as Window & { google?: GoogleAccounts }).google;
      if (!google || !slot.current) {
        errorRef.current();
        return;
      }
      if (pageNonce) applyExistingGoogleStyles(pageNonce);
      google.accounts.id.initialize({
        client_id: clientId,
        nonce,
        callback: (response) => {
          if (response.credential) credentialRef.current(response.credential, nonce);
          else errorRef.current();
        },
      });
      googleApi = google;
      paint();
    };
    script.onerror = () => errorRef.current();
    const observer = new ResizeObserver(() => paint());
    observer.observe(slot.current);
    document.head.appendChild(script);
    return () => {
      observer.disconnect();
      script.remove();
      restore?.();
    };
  }, [clientId]);

  if (!clientId) {
    return <button className="ax-btn ax-google" type="button" disabled>{unavailable}</button>;
  }
  return <div ref={slot} className="ax-google-slot" aria-label={label} />;
}
