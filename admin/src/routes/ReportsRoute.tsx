import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchReports, updateReport } from "../api/adminApi";
import { type ReportStatus } from "../api/schemas";
import { formatDisplayLabel } from "../utils/formatDisplayLabel";
import { formatAdminTextSnippet } from "../utils/formatAdminText";

const reportsQueryKey = ["admin-reports"] as const;
type ReportActionStatus = Extract<ReportStatus, "resolved" | "rejected">;

export function ReportsRoute() {
  const queryClient = useQueryClient();
  const reports = useQuery({
    queryKey: reportsQueryKey,
    queryFn: fetchReports
  });
  const mutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReportActionStatus }) =>
      updateReport(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reportsQueryKey });
      void queryClient.invalidateQueries({ queryKey: ["admin-quality"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });

  return (
    <div className="p-5">
      <h1 className="text-2xl font-black">Reports</h1>
      {reports.isLoading ? (
        <p className="mt-4 text-sm font-bold text-muted">Loading reports...</p>
      ) : null}
      {reports.isError ? (
        <p className="mt-4 text-sm font-bold text-red-700">Reports could not be loaded.</p>
      ) : null}
      {mutation.isError ? (
        <p className="mt-4 text-sm font-bold text-red-700">
          Report status update failed.
        </p>
      ) : null}
      <div className="mt-5 overflow-hidden rounded-lg border border-line bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="p-3">Reason</th>
              <th className="p-3">Description</th>
              <th className="p-3">Place</th>
              <th className="p-3">Report</th>
              <th className="p-3">Place status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {reports.data?.results.length === 0 ? (
              <tr>
                <td className="p-4 text-sm font-bold text-muted" colSpan={6}>
                  No open reports.
                </td>
              </tr>
            ) : null}
            {reports.data?.results.map((report) => (
              <tr key={report.id} className="border-t border-line">
                <td className="max-w-36 truncate p-3 font-bold">
                  {formatDisplayLabel(report.reason)}
                </td>
                <td className="max-w-64 truncate p-3 text-muted">
                  {formatAdminTextSnippet(report.description)}
                </td>
                <td className="max-w-56 p-3">
                  <div className="truncate font-bold">
                    {formatAdminTextSnippet(report.place_name) || "Unknown place"}
                  </div>
                  <div className="mt-1 break-all font-mono text-xs text-muted">
                    {report.place_id}
                  </div>
                </td>
                <td className="max-w-32 truncate p-3 font-bold">
                  {formatDisplayLabel(report.status)}
                </td>
                <td className="max-w-36 truncate p-3 font-bold capitalize">
                  {formatDisplayLabel(report.place_moderation_status) || "Unknown"}
                </td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <button
                      aria-label={`Resolve ${formatDisplayLabel(report.reason)} report for ${
                        formatAdminTextSnippet(report.place_name) || "Unknown place"
                      }`}
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate({ id: report.id, status: "resolved" })}
                      className={[
                        "rounded-md bg-accent px-3 py-2 font-bold text-white",
                        "disabled:opacity-50"
                      ].join(" ")}
                      type="button"
                    >
                      Resolve
                    </button>
                    <button
                      aria-label={`Reject ${formatDisplayLabel(report.reason)} report for ${
                        formatAdminTextSnippet(report.place_name) || "Unknown place"
                      }`}
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate({ id: report.id, status: "rejected" })}
                      className={[
                        "rounded-md border border-line px-3 py-2 font-bold",
                        "disabled:opacity-50"
                      ].join(" ")}
                      type="button"
                    >
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
