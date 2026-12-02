import { useRouter, type Href } from "expo-router";
import { Pressable } from "react-native";
import { Body, Card, Muted, Screen } from "@/components/ui";

const ITEMS: { href: Href; title: string; note: string }[] = [
  { href: "/browse/assistant", title: "Assistant", note: "Ask about your debts, payments and savings" },
  { href: "/browse/tasks", title: "Tasks", note: "Open tasks, add and complete" },
  { href: "/browse/savings", title: "Savings and investments", note: "Goals and holdings" },
  { href: "/browse/health", title: "Health", note: "Appointments, medicines, latest readings" },
  { href: "/browse/career", title: "Career", note: "Applications and certifications" },
  { href: "/browse/knowledge", title: "Knowledge", note: "Search your notes" },
];

export default function More() {
  const router = useRouter();
  return (
    <Screen>
      {ITEMS.map((i) => (
        <Pressable key={i.title} accessibilityRole="button" accessibilityLabel={i.title} onPress={() => router.push(i.href)}>
          <Card><Body style={{ fontWeight: "600" }}>{i.title}</Body><Muted>{i.note}</Muted></Card>
        </Pressable>
      ))}
    </Screen>
  );
}
