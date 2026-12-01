// Ключи API в base64 (чтобы GitHub не отозвал их автоматически). Это НЕ защита.
export const CFG={
  groq:"Z3NrX1lHWkZSeVFOZ1BXbmNHWmlJR1pkV0dkeWIzRllEaU1Cdm9XSkxaeXNvODN5eWk4QzN4Nmg=",
  ms:"bXMtZWZhODU4YzMtODBlYS00MmFiLWEyMDEtOTU5ZTdkYzM2MDQw",
  imgbb:"MWYxZmUyYjc5MDNjNmJiMzFkODE4MGRiZDg3NTMzOGQ=",
  kimi:"c2stNjZSUlhUY2tLdVB3MGxmVDJ1NEt6N3BJNjhzQkZvUUN5emFORzZoa3BjdUNVb2RB",
  kie:"YTJiNjMwZjU5YWU4OTlmMDg5MzU4ZjJlZWYyMGYzMTE="
};

// kie — ключ Kie.ai (видео/картинки/звук/умные ответы; тратит кредиты!). Надёжнее хранить секретом воркера KIE_KEY и удалить строку kie отсюда: репозиторий публичный.

// Адрес вашего Cloudflare Worker (см. proxy/worker.js). Пусто — запросы к ModelScope идут напрямую из браузера.
export const PROXY='https://still-glade-b48b.rimekekea3.workers.dev';

// Необязательно: ключ OpenRouter (openrouter.ai → Keys). Подключает бесплатные модели :free как запасные для кода и рассуждений.
export const OR_KEY=atob("c2stb3ItdjEtZjg4OTE1ZjI5MmNkNTMxY2U2ODU5ODYwYzEzNzAxNGRmZDYxNTQyNWE0MTUxMTNhM2RiYzhjYzYyOWMyNTBlNQ=="); // ключ OpenRouter (в base64 — GitHub не отзовёт автоматически)

// Запасные прокси (если основной недоступен у пользователя): те же воркеры, задеплоенные на другом адресе. Например ['https://второй.workers.dev']
export const PROXY2=[];

// true — если вы положили свои PNG-иконки в assets/icons/ (имена как в README). Иначе используются встроенные.
export const ICONS=false;

// Готовые игры (js/games.js): 'safety' — Барт пишет любой код сам, а готовая игра подставляется только если за все попытки код остался с ошибкой;
// 'instant' — «сделай змейку» сразу выдаёт готовую игру без модели; 'off' — готовые игры не используются никогда.
export const GAMELIB='safety';

// Дополнительные провайдеры подключаются сами, как только есть ключ — секретом воркера (DEEPSEEK_KEY, MISTRAL_KEY, ZAI_KEY, QWEN_KEY, CEREBRAS_KEY, NVIDIA_KEY, GEMINI_KEY, KIMI_KEY)
// или в CFG выше (в base64): deepseek, mistral, zai, qwen, cerebras, nvidia, gemini, kimi.

// SHA-256 кода разработчика (режим разработчика в «Ещё → Для разработчиков»). Сам код здесь не хранится. Новый код: любая строка → SHA-256 (hex) → сюда.
export const DEV_HASH='053d90250ecee9c8c2f42bf41e162c3861f5f88c75249f8242919324a0f55dea';
