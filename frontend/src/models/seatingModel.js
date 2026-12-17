// Frontend Model: merged Indoor Hall + Cold Entrance styling and demo triggers

export const INDOOR_SECTION = {
  title: "Indoor Hall (Heated VIP First → Elderly & Wheelchair → Normal)",
  sectionClass: "border-[#D5CEC2] bg-gradient-to-br from-[#F8F5EE] to-[#EDE8DF]",
};

export const DRAFTY_SECTION = {
  title: "Cold Entrance Zone",
  sectionClass: "border-[#B2CAE0] bg-gradient-to-br from-[#E5EEF6] to-[#D8E6F3]",
  badgeClass: "bg-sky-200/70 text-sky-950 border-sky-300",
};

export const DEMO_PROMPTS = [
  {
    label: "Heater Shortage (2 Tables)",
    command: "Make only 2 heated tables",
  },
  {
    label: "Put Kids with Grandmother",
    command: "Put kids with grandmother",
  },
  {
    label: "Late RSVP +8 (1 Wheelchair)",
    command: "Late RSVP 8 Kapoor guests, 1 wheelchair",
  },
  {
    label: "Separate Mausaji & Buaji",
    command: "Keep Mausaji and Buaji apart",
  },
];
