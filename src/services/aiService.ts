import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Common prompt instructions for filtering and parsing financial/subscription data.
 */
const SYSTEM_FILTER_INSTRUCTIONS = `
  CRITICAL FILTERING RULES:
  1. IGNORE all OTPs (One-Time Passwords), verification codes, login alerts, and security codes.
  2. IGNORE general marketing messages, promotional spam, and "offers" that do not contain a specific billing amount or renewal date.
  3. IGNORE one-time retail/grocery purchases (e.g., Starbucks, Walmart, Zomato) unless they are clearly recurring subscriptions.
  4. ONLY extract data if it relates to a recurring subscription (Netflix, Spotify, iCloud), a utility bill (Electricity, Water, Gas, Internet), or a service renewal (Domain, Hosting, SaaS).
  5. Look for keywords like: "renewed", "subscription", "billed", "payment of", "due on", "expires", "membership", "pack valid for", "cycle".
  6. If the message is a bank debit alert, only include it if the merchant is a known subscription service or utility provider.
`;

export async function parseReceiptImage(file: File) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const model = "gemini-3-flash-preview";
  
  const prompt = `
    ${SYSTEM_FILTER_INSTRUCTIONS}
    
    TASK: Extract subscription or bill details from this receipt image.
    OBJECTIVE: Identify the service name, amount, currency, next billing date, and billing cycle.
    
    STRICT JSON OUTPUT FORMAT:
    {
      "name": "string",
      "amount": number,
      "currency": "string",
      "nextBillingDate": "YYYY-MM-DD",
      "cycle": "monthly" | "yearly" | "one-time"
    }

    If the image is not a receipt or bill for a recurring service, return the JSON with null values.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: file.type,
              data: base64.split(',')[1],
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          amount: { type: Type.NUMBER },
          currency: { type: Type.STRING },
          nextBillingDate: { type: Type.STRING, description: "Format: YYYY-MM-DD" },
          cycle: { type: Type.STRING, enum: ["monthly", "yearly", "one-time"] },
        },
        required: ["name", "amount", "currency", "nextBillingDate", "cycle"],
      },
    },
  });

  return JSON.parse(response.text);
}

export async function parseReceiptScreenshot(base64Image: string) {
  const model = "gemini-3-flash-preview";
  
  const prompt = `
    ${SYSTEM_FILTER_INSTRUCTIONS}
    
    TASK: Extract subscription or bill details from this screenshot.
    OBJECTIVE: Identify the service name, amount, currency, category, recurrence, and due date.
    If the image is not a receipt or bill for a recurring service, return a JSON object with all fields set to null.

    EXTRACTION GUIDELINES:
    - name: Merchant or service provider.
    - amount: Numeric value only.
    - currency: Currency symbol or code.
    - category: Entertainment, Utilities, Education, Software, Health, Other.
    - recurrence: weekly, monthly, quarterly, yearly.
    - dueDate: ISO date string if found.
    - isFreeTrial: boolean.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/png",
              data: base64Image.split(',')[1] || base64Image,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          amount: { type: Type.NUMBER },
          currency: { type: Type.STRING },
          category: { type: Type.STRING },
          recurrence: { type: Type.STRING },
          dueDate: { type: Type.STRING },
          isFreeTrial: { type: Type.BOOLEAN },
        },
      },
    },
  });

  return JSON.parse(response.text);
}

export async function parseSmsText(text: string) {
  const model = "gemini-3-flash-preview";
  
  const prompt = `
    ${SYSTEM_FILTER_INSTRUCTIONS}
    
    TASK: Extract subscription or bill details from this SMS or Text message.
    MESSAGE:
    "${text}"

    OBJECTIVE: Identify the service name, amount, currency, category, recurrence, and free trial status.
    If the message is an OTP, promotional spam, or unrelated to recurring payments, return a JSON object with all fields set to null.

    EXTRACTION GUIDELINES:
    - name: Merchant or service provider (e.g., "Airtel", "Netflix").
    - amount: Numeric value only.
    - currency: Currency symbol or code (e.g., "₹", "Rs", "USD").
    - category: Entertainment, Utilities, Education, Software, Health, Other.
    - recurrence: weekly, monthly, quarterly, yearly.
    - isFreeTrial: boolean.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          amount: { type: Type.NUMBER },
          currency: { type: Type.STRING },
          category: { type: Type.STRING },
          recurrence: { type: Type.STRING },
          dueDate: { type: Type.STRING },
          isFreeTrial: { type: Type.BOOLEAN },
        },
      },
    },
  });

  return JSON.parse(response.text);
}

export async function bulkParseSms(text: string) {
  const model = "gemini-3-flash-preview";
  
  const prompt = `
    ${SYSTEM_FILTER_INSTRUCTIONS}
    
    TASK: Analyze the provided text block containing multiple SMS messages, bank alerts, or service notifications.
    TEXT TO ANALYZE:
    "${text}"

    OBJECTIVE: Identify and extract all potential recurring subscriptions, utility bills, or service renewals.

    STRICT FILTERING CRITERIA (DO NOT INCLUDE):
    - OTPs/Verification codes (e.g., "123456 is your OTP", "Verification code: 9876", "Your login code is...").
    - Personal messages or chats (e.g., "Hey, how are you?", "See you at 5").
    - Generic bank balance alerts (e.g., "Your A/c balance is Rs. 5000", "A/c 1234 credited with...").
    - One-time promotional spam/offers (e.g., "Get 50% off on your next order", "Win a car today!", "Cashback offer inside").
    - One-time retail/food purchases (e.g., "Spent Rs. 500 at Starbucks", "Order from Zomato placed", "Payment to Swiggy successful").
    - Login/Security alerts (e.g., "New login detected on your account").
    - General news or weather alerts.

    EXTRACTION GUIDELINES:
    1. SERVICE NAME: Identify the specific merchant or service (e.g., "Netflix", "Airtel", "Spotify", "iCloud", "Adobe").
    2. AMOUNT & CURRENCY: Extract the exact numeric value and the currency (e.g., "₹", "Rs", "USD", "$").
    3. RECURRENCE: Infer the billing cycle:
       - "Monthly", "per month", "pack valid for 28 days" -> monthly
       - "Annual", "Yearly", "per year", "12 months" -> yearly
       - "Weekly", "7 days" -> weekly
       - "Quarterly", "3 months" -> quarterly
       - Default to 'monthly' for utility bills (Electricity, Water, Gas) unless specified.
    4. CATEGORY: Assign one of: Entertainment, Utilities, Education, Software, Health, Other.
    5. FREE TRIAL: Flag as true if keywords like "trial", "free for 30 days", "introductory offer" are present.

    OUTPUT FORMAT:
    Return a JSON array of objects. 
    If no valid subscriptions or bills are found, return an empty array [].
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            currency: { type: Type.STRING },
            category: { type: Type.STRING },
            recurrence: { type: Type.STRING },
            isFreeTrial: { type: Type.BOOLEAN },
          },
        },
      },
    },
  });

  return JSON.parse(response.text);
}
