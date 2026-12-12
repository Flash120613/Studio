/*
 * ZENTRALE EINSTELLUNGEN – hier trägst du morgen deine Daten ein.
 * Siehe README.md → "Checkliste zum Start".
 */
window.STUDIO_CONFIG = {
  // Name deiner Marke (taucht in Kopfzeile, Titel und Fußzeile auf)
  brand: "Klarwerk",
  tagline: "Kleine Werkzeuge, die echte Papierkram-Probleme lösen.",

  // Bezahlung über Lemon Squeezy (übernimmt Zahlungsabwicklung, Rechnungen & Umsatzsteuer als "Merchant of Record").
  // "demo"   = Testmodus: Schlüssel aus demoKeys schalten Pro frei (zum Ausprobieren, VOR dem Start auf "lemonsqueezy" stellen!)
  // "lemonsqueezy" = echte Lizenzprüfung
  licenseMode: "demo",
  demoKeys: ["DEMO-PRO-2026"],

  // Ein Abo für ALLE Tools (optional). productId aus Lemon Squeezy eintragen.
  bundle: {
    name: "Klarwerk Komplett",
    price: "9,99 € / Monat",
    priceYearly: "79 € / Jahr",
    checkoutUrl: "",          // z. B. https://deinshop.lemonsqueezy.com/buy/xxxx
    productId: null           // z. B. 123456
  },

  products: {
    nebenkosten: {
      name: "Nebenkosten-Abrechnung Pro",
      price: "4,99 € / Monat",
      priceYearly: "39 € / Jahr",
      checkoutUrl: "",
      productId: null
    },
    uebergabe: {
      name: "Übergabeprotokoll Pro",
      price: "3,99 € / Monat",
      priceYearly: "29 € / Jahr",
      checkoutUrl: "",
      productId: null
    },
    vereinskasse: {
      name: "Vereinskasse Pro",
      price: "3,99 € / Monat",
      priceYearly: "35 € / Jahr",
      checkoutUrl: "",
      productId: null
    },
    stundenzettel: {
      name: "Minijob-Stundenzettel Pro",
      price: "3,99 € / Monat",
      priceYearly: "35 € / Jahr",
      checkoutUrl: "",
      productId: null
    },
    nkcheck: {
      name: "Nebenkosten-Check Pro",
      price: "2,99 € / Monat",
      priceYearly: "19 € / Jahr",
      checkoutUrl: "",
      productId: null
    }
  }
};
