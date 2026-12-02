import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isMediaProductionUser } from "@/lib/constants";
import { getVnMonthKey, getVnWeekBounds } from "@/lib/dates";
import { WeeklyReportsView } from "@/components/weekly-reports-view";

export default async function ReportsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { weekStartStr, weekEndStr } = getVnWeekBounds();
  const monthKey = getVnMonthKey();
  const showFanpageTab = !isMediaProductionUser(user.role, user.departmentScope);

  return (
    <WeeklyReportsView
      initialWeekStart={weekStartStr}
      initialWeekEnd={weekEndStr}
      initialMonthKey={monthKey}
      currentUserId={user.id}
      currentUserName={user.name}
      currentUserRole={user.role}
      showFanpageTab={showFanpageTab}
    />
  );
}
