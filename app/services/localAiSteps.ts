// app/services/localAiSteps.ts
// Setup steps for "Use AI on your computer", per system. Only this site is allowed to use the
// model (never "*": that would let any website you visit use it).

export const SITE_ORIGIN = "https://nityagehlot.github.io";
export type LocalAiSystem = "mac" | "windows" | "linux";
export type LocalAiStep = { title: string; command?: string; link?: string };

const DOWNLOAD = "https://ollama.com/download";
const PULL: LocalAiStep = {
  title: "Download the model (about 4.4 GB, once). Open Terminal and run:",
  command: "ollama pull mistral",
};

export const LOCAL_AI_STEPS: Record<LocalAiSystem, LocalAiStep[]> = {
  mac: [
    { title: `Download Ollama for Mac from ${DOWNLOAD}, open it, and follow the installer.`, link: DOWNLOAD },
    PULL,
    {
      title:
        "Let this site use it. In Terminal, run the line below, then quit Ollama (menu bar icon › Quit) and open it again. Your Mac forgets this setting when it restarts, so run it again after you restart.",
      command: `launchctl setenv OLLAMA_ORIGINS "${SITE_ORIGIN}"`,
    },
  ],
  windows: [
    { title: `Download Ollama for Windows from ${DOWNLOAD} and run the installer.`, link: DOWNLOAD },
    { ...PULL, title: "Download the model (about 4.4 GB, once). Open PowerShell and run:" },
    {
      title:
        "Let this site use it. Open Settings › System › About › Advanced system settings › Environment Variables. Under User variables click New, name it OLLAMA_ORIGINS and set the value below. Then quit Ollama (taskbar icon › Quit) and open it again.",
      command: SITE_ORIGIN,
    },
    {
      title: "Or do the same in PowerShell, then quit and reopen Ollama:",
      command: `setx OLLAMA_ORIGINS "${SITE_ORIGIN}"`,
    },
  ],
  linux: [
    {
      title: `Install Ollama (instructions at ${DOWNLOAD}). In a terminal run:`,
      command: "curl -fsSL https://ollama.com/install.sh | sh",
      link: DOWNLOAD,
    },
    PULL,
    {
      title: "Let this site use it. Run the first line; in the editor that opens, add the two lines shown in the next box, save, then restart Ollama.",
      command: "sudo systemctl edit ollama",
    },
    { title: "Lines to add:", command: `[Service]\nEnvironment="OLLAMA_ORIGINS=${SITE_ORIGIN}"` },
    { title: "Restart Ollama:", command: "sudo systemctl restart ollama" },
  ],
};

export function detectSystem(userAgent: string): LocalAiSystem {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Mac OS X|Macintosh/i.test(userAgent)) return "mac";
  return "linux";
}
