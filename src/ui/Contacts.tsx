import { useRef, useState, type FormEvent } from 'react'
import { Users } from 'lucide-react'
import { contacts, type Contact, upsertCustomContact } from '../core/contacts'
import type { Language } from '../core/parser'
import { local } from './copy'

interface Props {
  customContacts: Contact[]
  language: Language
  activeRecipientId?: string
  onSave: (contacts: Contact[]) => boolean
}

export function Contacts({ customContacts, language, activeRecipientId, onSave }: Props) {
  const t = local(language)
  const [editingId, setEditingId] = useState<string>()
  const [deleteId, setDeleteId] = useState<string>()
  const [name, setName] = useState('')
  const [upi, setUpi] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const nameInput = useRef<HTMLInputElement>(null)
  const cancel = t('Cancel', 'रद्द करें', 'રદ કરો', 'Cancel karein')
  const storageError = t('This browser could not save your contacts.', 'यह ब्राउज़र आपके संपर्क सहेज नहीं सका।', 'આ બ્રાઉઝર તમારા સંપર્કો સાચવી શક્યું નહીં.', 'Browser aapke contacts save nahi kar saka.')

  function resetForm() {
    setEditingId(undefined)
    setName('')
    setUpi('')
    setError('')
    nameInput.current?.focus()
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editingId && activeRecipientId === editingId) return
    const id = editingId ?? `custom:${crypto.getRandomValues(new Uint32Array(4)).join('-')}`
    const next = upsertCustomContact(customContacts, { id, name, upi })
    if (!next || !onSave(next)) {
      setStatus('')
      setError(next ? storageError : t(
        'Enter a name and a valid UPI ID that you haven’t already saved.',
        'नाम और ऐसा सही UPI ID डालें जो पहले से सहेजा न गया हो।',
        'નામ અને હજી સાચવ્યું ન હોય એવું માન્ય UPI ID દાખલ કરો.',
        'Naam aur ek valid UPI ID daalein jo pehle se saved na ho.',
      ))
      return
    }
    resetForm()
    setStatus(t('Contact saved.', 'संपर्क सहेजा गया।', 'સંપર્ક સાચવ્યો.', 'Contact save ho gaya.'))
  }

  function startEdit(contact: Contact) {
    setEditingId(contact.id)
    setName(contact.name)
    setUpi(contact.upi)
    setStatus('')
    setError('')
    setDeleteId(undefined)
    nameInput.current?.focus()
  }

  function remove(contact: Contact) {
    if (activeRecipientId === contact.id) return
    if (!onSave(customContacts.filter(({ id }) => id !== contact.id))) {
      setStatus('')
      setError(storageError)
      return
    }
    if (editingId === contact.id) resetForm()
    else {
      setError('')
      nameInput.current?.focus()
    }
    setDeleteId(undefined)
    setStatus(t('Contact deleted.', 'संपर्क हटाया गया।', 'સંપર્ક કાઢ્યો.', 'Contact hata diya gaya.'))
  }

  return (
    <div className="settings-grid">
      <form className="panel settings-group" onSubmit={save} aria-labelledby="contact-form-heading">
        <h2 id="contact-form-heading">{editingId
          ? t('Edit contact', 'संपर्क बदलें', 'સંપર્ક બદલો', 'Contact edit karein')
          : t('Add a contact', 'संपर्क जोड़ें', 'સંપર્ક ઉમેરો', 'Contact jodein')}</h2>
        <label className="form-field">
          {t('Name', 'नाम', 'નામ', 'Naam')}
          <input ref={nameInput} type="text" maxLength={80} autoComplete="off" required value={name}
            onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="form-field">
          UPI ID
          <input type="text" maxLength={120} dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false}
            required placeholder="name@bank" value={upi} onChange={(event) => setUpi(event.target.value)} />
        </label>
        <div className="flow-actions">
          <button className="button primary-button" type="submit">{t('Save contact', 'संपर्क सहेजें', 'સંપર્ક સાચવો', 'Contact save karein')}</button>
          {editingId && <button className="button text-button" type="button" onClick={resetForm}>{cancel}</button>}
        </div>
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        <span role="status" className={status ? undefined : 'sr-only'}>{status}</span>
      </form>
      <section className="panel settings-group" aria-labelledby="contact-directory-heading">
        <h2 id="contact-directory-heading">{t('Saved contacts', 'सहेजे गए संपर्क', 'સાચવેલા સંપર્કો', 'Saved contacts')}</h2>
        <ul className="activity-list">
          {[...customContacts, ...contacts].map((contact) => {
            const demo = !contact.id.startsWith('custom:')
            const locked = !demo && activeRecipientId === contact.id
            const edit = t('Edit', 'बदलें', 'બદલો', 'Edit karein')
            const removeLabel = t('Delete', 'हटाएँ', 'કાઢો', 'Hatayein')
            const identity = `${contact.name}, ${contact.upi}`
            return (
              <li className="activity-row contact-row" key={contact.id}>
                <span className="activity-icon"><Users aria-hidden="true" size={19} /></span>
                <span className="activity-name">
                  <strong><bdi>{contact.name}</bdi></strong>
                  <small dir="ltr">{contact.upi}</small>
                  {demo && <small>{t('Demo contact', 'डेमो संपर्क', 'ડેમો સંપર્ક')}</small>}
                  {locked && <small>{t('Used in your current draft', 'मौजूदा ड्राफ्ट में शामिल है', 'હાલના ડ્રાફ્ટમાં વપરાય છે', 'Aapke current draft mein hai')}</small>}
                </span>
                {!demo && (deleteId === contact.id ? (
                  <div className="contact-actions flow-actions">
                    <span>{t('Delete this contact?', 'यह संपर्क हटाएँ?', 'આ સંપર્ક કાઢવો છે?', 'Yeh contact hatayein?')}</span>
                    <button className="button secondary-button" type="button" onClick={() => remove(contact)} aria-label={`${removeLabel} ${identity}`}>{removeLabel}</button>
                    <button className="button text-button" type="button" autoFocus onClick={() => {
                      setDeleteId(undefined)
                      nameInput.current?.focus()
                    }}>{cancel}</button>
                  </div>
                ) : (
                  <div className="contact-actions flow-actions">
                    <button className="button secondary-button" type="button" disabled={locked}
                      aria-label={`${edit} ${identity}`} onClick={() => startEdit(contact)}>{edit}</button>
                    <button className="button text-button" type="button" disabled={locked}
                      aria-label={`${removeLabel} ${identity}`} onClick={() => {
                        setDeleteId(contact.id)
                        setError('')
                        setStatus('')
                      }}>{removeLabel}</button>
                  </div>
                ))}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
