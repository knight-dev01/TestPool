import {useEffect, useState} from 'react';
import {fetchCompanyContactsApi} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import type {CompanyContact} from '../types/testpool.ts';

/** wa.me link with a friendly first line already typed. */
export function whatsappLink(number: string, text?: string): string {
  const digits = number.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

function WhatsAppIcon({className = 'w-5 h-5'}: {className?: string}) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1.1 2.7 11.5 11.5 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

/**
 * "Chat with your admin" on WhatsApp, for follow-ups. Shows the company's
 * admins who shared a number (the owner first); renders nothing when none did.
 */
export function WhatsAppContactCard({context}: {context?: string}) {
  const {user} = useAuth();
  const [contacts, setContacts] = useState<CompanyContact[]>([]);

  useEffect(() => {
    let active = true;
    fetchCompanyContactsApi()
      .then((list) => {
        if (active) setContacts(list.filter((c) => c.uid !== user?.uid));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid]);

  if (contacts.length === 0) return null;
  const me = user?.name?.split(' ')[0] || 'a teammate';
  const about = context ? ` about ${context}` : '';

  return (
    <section className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
      <p className="text-sm font-bold text-slate-900">Need to follow up?</p>
      <p className="mt-0.5 text-xs text-slate-600">Message your admin directly on WhatsApp.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {contacts.map((c) => (
          <a
            key={c.uid}
            href={whatsappLink(
              c.whatsapp,
              c.isCompany
                ? `Hi, it's ${me} from TestPool${about}. `
                : `Hi ${c.name.split(' ')[0]}, it's ${me} from TestPool${about}. `,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-bold text-white hover:bg-[#1ebe5b] spring-btn"
          >
            <WhatsAppIcon />
            Chat with {c.isCompany ? c.name : c.name.split(' ')[0]}
            {c.isOwner && contacts.length > 1 ? ' (owner)' : ''}
          </a>
        ))}
      </div>
    </section>
  );
}
