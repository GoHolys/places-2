import { useQuery } from "@tanstack/react-query";

import { fetchAuditLogs } from "../api/adminApi";
import { formatAuditMetadata } from "../utils/formatAuditMetadata";
import { formatAdminTextSnippet } from "../utils/formatAdminText";
import { formatDisplayLabel } from "../utils/formatDisplayLabel";
import { formatAdminDateTime } from "../utils/formatTimestamp";

export function AuditRoute() {
  const audit = useQuery({
    queryKey: ["admin-audit-logs"],
    queryFn: fetchAuditLogs
  });

  return (
    <div className="p-5">
      <h1 className="text-2xl font-black">Audit</h1>
      {audit.isLoading ? (
        <p className="mt-4 text-sm font-bold text-muted">Loading audit logs...</p>
      ) : null}
      {audit.isError ? (
        <p className="mt-4 text-sm font-bold text-red-700">
          Audit logs could not be loaded.
        </p>
      ) : null}
      <div className="mt-5 overflow-hidden rounded-lg border border-line bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="p-3">Time</th>
              <th className="p-3">Action</th>
              <th className="p-3">Entity</th>
              <th className="p-3">IP</th>
              <th className="p-3">Metadata</th>
            </tr>
          </thead>
          <tbody>
            {audit.data?.results.length === 0 ? (
              <tr>
                <td className="p-4 text-sm font-bold text-muted" colSpan={5}>
                  No audit logs yet.
                </td>
              </tr>
            ) : null}
            {audit.data?.results.map((log) => (
              <tr key={log.id} className="border-t border-line">
                <td className="p-3 font-mono text-xs">
                  {formatAdminDateTime(log.created_at)}
                </td>
                <td className="max-w-40 truncate p-3 font-bold">
                  {formatDisplayLabel(log.action)}
                </td>
                <td className="max-w-48 p-3">
                  {formatDisplayLabel(log.entity_type)}
                  {log.entity_id ? (
                    <span className="block break-all font-mono text-xs">{log.entity_id}</span>
                  ) : null}
                </td>
                <td className="max-w-36 truncate p-3">
                  {formatAdminTextSnippet(log.ip_address)}
                </td>
                <td className="max-w-96 break-all p-3 font-mono text-xs">
                  {formatAuditMetadata(log.metadata)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
