import type { Person } from "#domain/Person"
import type { Task } from "#domain/Task"
import type { Thread } from "#domain/Thread"

// Mock data for the prototype and the demo build. It's shaped exactly like
// the backend's JSON, so swapping in the real API changes no component.

const firstNames = ["Ava", "Mateo", "Priya", "Jonah", "Lena", "Kofi", "Sora", "Imani", "Felix", "Noor",
  "Diego", "Hana", "Ezra", "Maya", "Tariq", "Ines", "Oskar", "Zara", "Ravi", "Elin", "Theo", "Amara",
  "Nils", "Yuki", "Caleb", "Leila", "Bruno", "Ada", "Kai", "Rosa"]
const lastNames = ["Okafor", "Lindqvist", "Ramanathan", "Castillo", "Nakamura", "Brennan", "Haddad",
  "Moreau", "Adeyemi", "Kowalski", "Silva", "Fischer", "Achebe", "Novak", "Duarte"]
const roles = ["Product designer", "iOS engineer", "Frontend engineer", "Design lead", "PM",
  "Researcher", "Backend engineer", "QA", "Content designer", "Staff engineer"]
const teams = ["Core", "Mobile", "Platform", "Growth"]

export const people: ReadonlyArray<Person> = firstNames.map((first, i) => {
  const last = lastNames[(i * 7) % lastNames.length]!
  return {
    id: `p${i + 1}`,
    name: `${first} ${last}`,
    role: roles[(i * 3) % roles.length]!,
    team: teams[i % teams.length]!,
    email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
    photo: null
  }
})

const subjects = [
  "Tab bar spacing on small phones", "Review: onboarding copy v3", "Sheet dismiss gesture feels heavy",
  "Dark mode contrast audit", "Can we ship the new empty states?", "Notes from usability session 4",
  "Haptics: too many or too few?", "Design tokens naming", "Release train for 2.4", "Icon set licensing",
  "Split view breakpoint", "Offline banner wording", "Accessibility pass on forms", "Toast timing",
  "Avatar fallback colors", "Pull to refresh or not", "Dynamic type at XXL", "Safe area on landscape"
]
const previews = [
  "I tried it on an SE and the labels collide once you add a fifth item…",
  "Left comments inline. The second screen still reads like a legal notice.",
  "The spring is fine but the threshold is too far; most people give up halfway.",
  "Muted text fails AA on the editorial theme, everything else passes.",
  "Design is signed off, we only need the illustrations exported at 3x.",
  "Biggest finding: nobody found settings from the inbox. Recording attached.",
  "Proposal: success = light, destructive = warning, nothing on navigation.",
  "Leaning towards role-based names over raw values, see the doc.",
  "Cut is Thursday. Anything not merged by noon rides the next train."
]

const minutesAgo = (m: number) => new Date(Date.UTC(2026, 10, 28, 17, 0) - m * 60_000).toISOString()

export const threads: ReadonlyArray<Thread> = Array.from({ length: 48 }, (_, i) => {
  const author = people[(i * 5) % people.length]!
  const replier = people[(i * 11 + 3) % people.length]!
  const preview = previews[i % previews.length]!
  return {
    id: `t${i + 1}`,
    from: author.name,
    subject: subjects[i % subjects.length]! + (i >= subjects.length ? ` (${Math.floor(i / subjects.length) + 1})` : ""),
    preview,
    sentAt: minutesAgo(i * 47 + 3),
    unread: i % 3 === 0,
    starred: i % 7 === 2,
    messages: [
      { id: `t${i + 1}-1`, from: author.name, body: preview + " What do you think?", sentAt: minutesAgo(i * 47 + 90) },
      { id: `t${i + 1}-2`, from: replier.name, body: "Agreed on the direction. I'll mock two variants so we can compare them side by side.", sentAt: minutesAgo(i * 47 + 40) },
      { id: `t${i + 1}-3`, from: author.name, body: "Perfect, let's look at them in the prototype tomorrow.", sentAt: minutesAgo(i * 47 + 3) }
    ]
  }
})

export const tasks: ReadonlyArray<Task> = [
  { id: "k1", title: "Export illustrations at 3x", notes: "Empty states for inbox and tasks", priority: "high", done: false },
  { id: "k2", title: "Contrast audit for dark mode", notes: "", priority: "normal", done: false },
  { id: "k3", title: "Write release notes for 2.4", notes: "Keep it under 4 bullets", priority: "normal", done: true },
  { id: "k4", title: "Book usability session 5", notes: "", priority: "low", done: false },
  { id: "k5", title: "Prototype split view on iPad", notes: "Compare 320 vs 380 list width", priority: "high", done: false },
  { id: "k6", title: "Rename tokens to roles", notes: "", priority: "low", done: true }
]
