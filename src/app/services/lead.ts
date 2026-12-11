import { Injectable, inject, signal } from '@angular/core';
import { CALL_TIMES } from '../data/site-content';
import { SITE_CONFIG } from '../config/site-config';
import { TrafficSource, type Attribution } from './traffic-source';
import { Analytics } from './analytics';

export interface Lead {
  name: string;
  phone: string;
  service: string;
  details?: string;
  callTime?: string;
}

/** Повний JSON, який іде на вебхук автоматизації (Google Sheets + Telegram). */
export interface LeadPayload extends Lead {
  message: string;
  source: string;
  sourceLabel: string;
  attribution: Attribution;
  pageUrl: string;
  submittedAt: string;
}

/**
 * Сервіс відправки заявок.
 *
 * Відправляє структурований JSON на вебхук `SITE_CONFIG.leadWebhookUrl`
 * (автоматизація клієнта: запис у Google Sheets + повідомлення в Telegram)
 * і фіксує конверсію в аналітиці. Поки вебхук не задано — заявка виводиться
 * в консоль (fallback), щоб на етапі підготовки нічого не губилось.
 */
@Injectable({ providedIn: 'root' })
export class LeadService {
  private readonly trafficSource = inject(TrafficSource);
  private readonly analytics = inject(Analytics);

  /** Для серверної пастки на ботів: скільки відвідувач уже на сайті. */
  private readonly openedAt = Date.now();

  /** Остання надіслана заявка — для сторінки подяки. */
  readonly lastLead = signal<Lead | null>(null);

  async submit(lead: Lead): Promise<void> {
    const attribution = this.trafficSource.attribution;
    const payload: LeadPayload = {
      ...lead,
      message: this.composeMessage(lead),
      source: attribution.source,
      sourceLabel: this.trafficSource.label,
      attribution,
      pageUrl: typeof window !== 'undefined' ? window.location.href : '',
      submittedAt: new Date().toISOString(),
    };

    await this.deliver(payload);

    // Конверсія для реклами (GA4 / Meta Pixel / Google Ads через GTM).
    this.analytics.trackLead({
      service: lead.service,
      source: attribution.source,
      utm_campaign: attribution.utmCampaign,
      value: 1,
    });

    this.lastLead.set(lead);
  }

  /** Текст повідомлення, яке отримає майстер. */
  composeMessage(lead: Lead): string {
    const callTime = CALL_TIMES.find((t) => t.value === lead.callTime)?.label;
    const attr = this.trafficSource.attribution;

    const lines = [
      '🛠 Нова заявка із сайту «Свій майстер»',
      `Імʼя: ${lead.name}`,
      `Телефон: ${lead.phone}`,
      `Послуга: ${lead.service}`,
      lead.details ? `Уточнення: ${lead.details}` : null,
      callTime ? `Зручний час дзвінка: ${callTime}` : null,
      `Джерело переходу: ${this.trafficSource.label}`,
      attr.utmCampaign ? `Кампанія: ${attr.utmCampaign}` : null,
    ];

    return lines.filter(Boolean).join('\n');
  }

  /**
   * Доставка на власний ендпоінт `/api/lead` (сервер перевіряє й пересилає в n8n).
   * Форму все одно ведемо до сторінки подяки, а помилки логуємо.
   */
  private async deliver(payload: LeadPayload): Promise<void> {
    const url = SITE_CONFIG.leadWebhookUrl;
    if (!url) {
      console.info('[LeadService] Вебхук не задано — заявка (fallback):\n', payload);
      await new Promise((resolve) => setTimeout(resolve, 600));
      return;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Пастки для ботів, які перевіряє /api/lead: `hp` лишається порожнім, `t` — мс на сайті.
        body: JSON.stringify({ ...payload, hp: '', t: Date.now() - this.openedAt }),
        keepalive: true,
      });
      if (!response.ok) {
        console.error('[LeadService] Сервер не прийняв заявку:', response.status);
      }
    } catch (error) {
      console.error('[LeadService] Не вдалося надіслати заявку на вебхук:', error);
    }
  }
}
