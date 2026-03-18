'use client';

import { useState } from 'react';
import { SectionHeading } from '../../components/SectionHeading';
import { Card } from '../../components/Card';
import { EagleButton } from '../../components/EagleButton';

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#f77f00]/40 transition-colors';

const labelClass = 'block text-xs text-arc-text-3 mb-1';

const CONTACT_INFO = [
  {
    title: 'Email',
    value: 'studio@eagleprint.com',
    href: 'mailto:studio@eagleprint.com',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
      </svg>
    ),
  },
  {
    title: 'Phone',
    value: '+1 (555) 012-3456',
    href: 'tel:+15550123456',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
      </svg>
    ),
  },
  {
    title: 'Hours',
    value: 'Mon – Fri, 9 AM – 6 PM EST',
    href: null,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
];

const SERVICE_OPTIONS = [
  'Fine Art Giclée',
  'Commercial Fulfillment',
  'Large Format',
  'Rigid Substrates',
  'Canvas Prints',
  'Custom / Specialty',
  'Other',
];

export default function ContactPage() {
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // In production this would POST to an API
    setSubmitted(true);
  }

  return (
    <>
      {/* Header */}
      <section className="border-b border-arc-border-1">
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <SectionHeading
            accent="Contact"
            title="Get in Touch"
            subtitle="Whether you have a question about pricing, need a custom quote, or want to discuss a project — we're here to help. Response time: within 4 business hours."
          />
        </div>
      </section>

      {/* Content */}
      <section>
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-3 lg:items-start">
            {/* Contact Info */}
            <div className="space-y-4">
              {CONTACT_INFO.map(({ title, value, href, icon }) => (
                <Card key={title}>
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f77f00]/10 text-[#f77f00]">
                      {icon}
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                        {title}
                      </h3>
                      {href ? (
                        <a
                          href={href}
                          className="mt-1 block text-sm text-arc-text-1 hover:text-[#f77f00] transition-colors"
                        >
                          {value}
                        </a>
                      ) : (
                        <p className="mt-1 text-sm text-arc-text-1">{value}</p>
                      )}
                    </div>
                  </div>
                </Card>
              ))}

              <Card>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                  What to Include
                </h3>
                <ul className="space-y-2">
                  {[
                    'Project type (fine art, commercial, etc.)',
                    'Approximate quantity and sizes',
                    'Preferred substrate or paper',
                    'File format and colour space',
                    'Deadline or timeline requirements',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-arc-text-2">
                      <span className="mt-1 h-1 w-1 rounded-full bg-[#f77f00] shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>

            {/* Form */}
            <div className="lg:col-span-2">
              <Card>
                {submitted ? (
                  <div className="py-12 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10">
                      <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-arc-text-1">Message Sent</h3>
                    <p className="mt-2 text-xs text-arc-text-2">
                      Thank you for reaching out. We&apos;ll respond within 4 business hours.
                    </p>
                    <button
                      onClick={() => setSubmitted(false)}
                      className="mt-4 text-xs font-medium text-[#f77f00] hover:text-[#f99d2a] transition-colors"
                    >
                      Send another message
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="contact-name" className={labelClass}>Full Name</label>
                        <input
                          id="contact-name"
                          name="name"
                          type="text"
                          required
                          placeholder="Jane Smith"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-email" className={labelClass}>Email Address</label>
                        <input
                          id="contact-email"
                          name="email"
                          type="email"
                          required
                          placeholder="jane@example.com"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="contact-company" className={labelClass}>Company / Gallery (optional)</label>
                        <input
                          id="contact-company"
                          name="company"
                          type="text"
                          placeholder="Acme Gallery"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-phone" className={labelClass}>Phone (optional)</label>
                        <input
                          id="contact-phone"
                          name="phone"
                          type="tel"
                          placeholder="+1 (555) 000-0000"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="contact-service" className={labelClass}>Service Type</label>
                      <select
                        id="contact-service"
                        name="service"
                        required
                        className={inputClass}
                      >
                        <option value="">Select a service…</option>
                        {SERVICE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="contact-message" className={labelClass}>Project Details</label>
                      <textarea
                        id="contact-message"
                        name="message"
                        required
                        rows={5}
                        placeholder="Tell us about your project — sizes, quantities, substrates, timeline…"
                        className={inputClass}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <p className="text-[10px] text-arc-text-3">
                        We respond within 4 business hours.
                      </p>
                      <EagleButton type="submit">
                        Send Message
                      </EagleButton>
                    </div>
                  </form>
                )}
              </Card>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
