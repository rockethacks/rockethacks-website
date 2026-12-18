"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { ConfirmRemoveDialog } from "@/components/staff/ConfirmRemoveDialog";
import * as XLSX from "xlsx";

export default function AdminPage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedApp, setSelectedApp] = useState<any>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  useEffect(() => {
    async function loadData() {
      await loadApplications();
      await loadStats();
      setLoading(false);
    }
    loadData();
  }, []);

  const calculateRsvpStats = () => {
    const rsvpCount = applications.filter((app) => app.rsvp_attending).length;
    const rsvpFirstTimers = applications.filter(
      (app) => app.rsvp_attending && app.first_hackathon,
    ).length;

    return {
      status: "rsvp",
      count: rsvpCount,
      first_time_hackers: rsvpFirstTimers,
    };
  };

  const loadApplications = async () => {
    const { data, error } = await supabase
      .from("applicants")
      .select("*")
      .order("submitted_at", { ascending: false });

    if (error) {
      console.error("Error loading applications:", error);
    } else {
      setApplications(data || []);
    }
  };

  const loadStats = async () => {
    const { data, error } = await supabase
      .rpc("get_application_stats");

    if (error) {
      console.error("Error loading stats:", error);
    } else {
      setStats(data);
    }
  };

  const updateStatus = async (applicantId: string, newStatus: string) => {
    const { error } = await supabase
      .from("applicants")
      .update({ status: newStatus })
      .eq("id", applicantId);

    if (error) {
      console.error("Error updating status:", error);
      alert("Failed to update status");
    } else {
      await loadApplications();
      await loadStats();
      setSelectedApp(null);
    }
  };

  const removeApplicant = async () => {
    if (!selectedApp?.user_id) {
      setRemoveError("This applicant has no linked login account.");
      return;
    }
    setRemoving(true);
    setRemoveError("");
    const { error } = await supabase.rpc("admin_purge_user", {
      p_user_id: selectedApp.user_id,
    });
    if (error) {
      setRemoveError(error.message);
      setRemoving(false);
      return;
    }
    setConfirmRemove(false);
    setSelectedApp(null);
    await loadApplications();
    await loadStats();
    setRemoving(false);
  };

  const filteredApplications = applications.filter((app) => {
    const matchesFilter = filter === "all" || app.status === filter;
    const fullName = `${app.first_name} ${app.last_name}`.toLowerCase();
    const matchesSearch =
      searchTerm === "" ||
      fullName.includes(searchTerm.toLowerCase()) ||
      app.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.school.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-yellow-500/20 text-yellow-400";
      case "accepted":
        return "bg-green-500/20 text-green-400";
      case "rejected":
        return "bg-red-500/20 text-red-400";
      case "waitlisted":
        return "bg-blue-500/20 text-blue-400";
      case "rsvp":
        return "bg-purple-500/20 text-purple-400";
      default:
        return "bg-gray-500/20 text-gray-400";
    }
  };

  const getRsvpColor = (rsvpAttending: boolean) => {
    return rsvpAttending
      ? "bg-green-500/20 text-green-400"
      : "bg-white/10 text-gray-200";
  };

  const exportToExcel = () => {
    // Prepare data with headers
    const data = filteredApplications.map((app) => ({
      "First Name": app.first_name || "",
      "Last Name": app.last_name || "",
      Email: app.email,
      Phone: app.phone_number || "",
      Age: app.age || "",
      School: app.school,
      Major: app.major || "",
      "Level of Study": app.level_of_study || "",
      Country: app.country_of_residence || "",
      Gender: app.gender || "",
      Pronouns: app.pronouns || "",
      Status: app.status,
      RSVP: app.rsvp_attending ? "Yes" : "No",
      "First Hackathon": app.first_hackathon ? "Yes" : "No",
      "T-Shirt Size": app.tshirt_size || "",
      "Dietary Restrictions": Array.isArray(app.dietary_restrictions)
        ? app.dietary_restrictions.join("; ")
        : app.dietary_restrictions || "",
      "Race/Ethnicity": Array.isArray(app.race_ethnicity)
        ? app.race_ethnicity.join("; ")
        : app.race_ethnicity || "",
      "Team Name": app.team_name || "",
      GitHub: app.github_url || "",
      LinkedIn: app.linkedin_url || "",
      Portfolio: app.portfolio_url || "",
      "Special Accommodations": app.special_accommodations || "",
      "Submitted At": new Date(app.submitted_at).toLocaleString(),
    }));

    // Create worksheet
    const worksheet = XLSX.utils.json_to_sheet(data);

    // Set column widths for better readability
    const columnWidths = [
      { wch: 15 }, // First Name
      { wch: 15 }, // Last Name
      { wch: 30 }, // Email
      { wch: 15 }, // Phone
      { wch: 8 }, // Age
      { wch: 35 }, // School
      { wch: 25 }, // Major
      { wch: 15 }, // Level of Study
      { wch: 20 }, // Country
      { wch: 12 }, // Gender
      { wch: 12 }, // Pronouns
      { wch: 12 }, // Status
      { wch: 10 }, // RSVP
      { wch: 15 }, // First Hackathon
      { wch: 12 }, // T-Shirt Size
      { wch: 25 }, // Dietary Restrictions
      { wch: 25 }, // Race/Ethnicity
      { wch: 20 }, // Team Name
      { wch: 30 }, // GitHub
      { wch: 30 }, // LinkedIn
      { wch: 30 }, // Portfolio
      { wch: 40 }, // Special Accommodations
      { wch: 20 }, // Submitted At
    ];
    worksheet["!cols"] = columnWidths;

    // Create workbook and add worksheet
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Applications");

    // Generate Excel file and trigger download
    const fileName = `RocketHacks_2027_Applications_${new Date().toISOString().split("T")[0]}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-[#A0B4A5] text-xl">Loading applications...</div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Applicants</h2>
        <p className="text-sm text-[#A0B4A5] mt-1">
          Manage RocketHacks 2027 applications
        </p>
      </div>

        {/* Stats */}
        {stats && stats.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
            {stats.map((stat: any) => (
              <div
                key={stat.status}
                className="bg-[#14271C] rounded-xl border border-[#294536] p-6"
              >
                <div
                  className={`inline-block px-3 py-1 rounded-lg text-sm font-semibold uppercase mb-2 ${getStatusColor(stat.status)}`}
                >
                  {stat.status}
                </div>
                <div className="text-3xl font-bold text-white">
                  {stat.count}
                </div>
                <div className="text-sm text-[#A0B4A5] mt-2">
                  {stat.first_time_hackers} first-timers
                </div>
              </div>
            ))}
            {/* RSVP Card */}
            {applications.length > 0 && (
              <div className="bg-[#14271C] rounded-xl border border-[#294536] p-6">
                <div className="inline-block px-3 py-1 rounded-lg text-sm font-semibold uppercase mb-2 bg-purple-500/20 text-purple-400">
                  RSVP
                </div>
                <div className="text-3xl font-bold text-white">
                  {calculateRsvpStats().count}
                </div>
                <div className="text-sm text-[#A0B4A5] mt-2">
                  {calculateRsvpStats().first_time_hackers} first-timers
                </div>
              </div>
            )}
          </div>
        )}

        {/* Controls */}
        <div className="bg-[#14271C] rounded-2xl border border-[#294536] p-6 mb-6">
          <div className="flex flex-col md:flex-row gap-4 items-center">
            <input
              type="text"
              placeholder="Search by name, email, or school..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 px-4 py-2 bg-[#0B1A12] border border-[#294536] rounded-lg text-[#E7EFE9] placeholder-[#A0B4A5] focus:outline-none focus:ring-2 focus:ring-[#A3D977]"
            />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="px-4 py-2 bg-[#0B1A12] border border-[#294536] rounded-lg text-[#E7EFE9] focus:outline-none focus:ring-2 focus:ring-[#A3D977] [&>option]:bg-[#0B1A12] [&>option]:text-[#E7EFE9]"
            >
              <option value="all">All Applications</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
              <option value="waitlisted">Waitlisted</option>
            </select>
            <button
              onClick={exportToExcel}
              className="px-6 py-2 bg-[#A3D977] hover:bg-[#8FC65E] text-[#0B1A12] font-semibold rounded-lg transition-all duration-200"
            >
              Export Excel
            </button>
          </div>
          <div className="mt-4 text-sm text-[#A0B4A5]">
            Showing {filteredApplications.length} of {applications.length}{" "}
            applications
          </div>
        </div>

        {/* Applications Table */}
        <div className="bg-[#14271C] rounded-2xl border border-[#294536] overflow-hidden">
          <div className="overflow-y-auto custom-scrollbar max-h-[600px]">
            <table className="w-full">
              <thead className="bg-[#101F17]">
                <tr className="text-left text-[#A0B4A5] text-sm uppercase tracking-wider">
                  <th className="px-6 py-4">Name</th>
                  <th className="px-6 py-4">School</th>
                  <th className="px-6 py-4">Major</th>
                  <th className="px-6 py-4">RSVP</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Submitted</th>
                  <th className="px-6 py-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#294536]">
                {filteredApplications.map((app) => (
                  <tr
                    key={app.id}
                    className="text-[#E7EFE9] hover:bg-[#1D3528] transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold">
                        {app.first_name} {app.last_name}
                      </div>
                      <div className="text-sm text-[#A0B4A5]">{app.email}</div>
                    </td>
                    <td className="px-6 py-4 text-[#A0B4A5]">{app.school}</td>
                    <td className="px-6 py-4 text-[#A0B4A5]">
                      {app.major || "-"}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-semibold uppercase ${getRsvpColor(!!app.rsvp_attending)}`}
                      >
                        {!!app.rsvp_attending ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-semibold uppercase ${getStatusColor(app.status)}`}
                      >
                        {app.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-[#A0B4A5] text-sm">
                      {new Date(app.submitted_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => setSelectedApp(app)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-all duration-200"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredApplications.length === 0 && (
              <div className="text-center py-12 text-gray-400">
                No applications found matching your criteria.
              </div>
            )}
          </div>
        </div>

      {/* Application Detail Modal */}
      {selectedApp && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedApp(null)}
        >
          <div
            className="bg-[#14271C] border border-[#294536] rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-8">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h2 className="text-3xl font-bold text-white">
                    {selectedApp.first_name} {selectedApp.last_name}
                  </h2>
                  <p className="text-[#A0B4A5]">{selectedApp.email}</p>
                </div>
                <button
                  onClick={() => setSelectedApp(null)}
                  className="text-gray-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                      Personal
                    </h3>
                    <div className="space-y-1 text-[#E7EFE9]">
                      <p>Phone: {selectedApp.phone_number || "N/A"}</p>
                      <p>Age: {selectedApp.age || "N/A"}</p>
                      <p>
                        Country: {selectedApp.country_of_residence || "N/A"}
                      </p>
                      <p>Gender: {selectedApp.gender || "N/A"}</p>
                      <p>Pronouns: {selectedApp.pronouns || "N/A"}</p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                      Education
                    </h3>
                    <div className="space-y-1 text-[#E7EFE9]">
                      <p>School: {selectedApp.school}</p>
                      <p>Major: {selectedApp.major || "N/A"}</p>
                      <p>Level: {selectedApp.level_of_study || "N/A"}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                      Links
                    </h3>
                    <div className="space-y-1 text-[#E7EFE9]">
                      {selectedApp.github_url && (
                        <p>
                          <a
                            href={selectedApp.github_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300"
                          >
                            GitHub →
                          </a>
                        </p>
                      )}
                      {selectedApp.linkedin_url && (
                        <p>
                          <a
                            href={selectedApp.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300"
                          >
                            LinkedIn →
                          </a>
                        </p>
                      )}
                      {selectedApp.portfolio_url && (
                        <p>
                          <a
                            href={selectedApp.portfolio_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300"
                          >
                            Portfolio →
                          </a>
                        </p>
                      )}
                      {selectedApp.resume_url && (
                        <p>
                          <a
                            href={selectedApp.resume_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 hover:text-blue-300"
                          >
                            Resume →
                          </a>
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                      Event Details
                    </h3>
                    <div className="space-y-1 text-[#E7EFE9]">
                      <p>
                        First Hackathon:{" "}
                        {selectedApp.first_hackathon ? "Yes" : "No"}
                      </p>
                      <p>Team: {selectedApp.team_name || "N/A"}</p>
                      <p>T-Shirt: {selectedApp.tshirt_size || "N/A"}</p>
                      <p>
                        Dietary:{" "}
                        {Array.isArray(selectedApp.dietary_restrictions)
                          ? selectedApp.dietary_restrictions.join(", ")
                          : selectedApp.dietary_restrictions || "None"}
                      </p>
                      <p>
                        Race/Ethnicity:{" "}
                        {Array.isArray(selectedApp.race_ethnicity)
                          ? selectedApp.race_ethnicity.join(", ")
                          : selectedApp.race_ethnicity || "N/A"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {selectedApp.special_accommodations && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                    Special Accommodations
                  </h3>
                  <p className="text-[#E7EFE9] bg-[#0B1A12] p-4 rounded-lg border border-[#294536]">
                    {selectedApp.special_accommodations}
                  </p>
                </div>
              )}

              {selectedApp.resume_markdown && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-[#A0B4A5] uppercase mb-2">
                    Resume (Parsed)
                  </h3>
                  <div className="text-[#E7EFE9] bg-[#0B1A12] border border-[#294536] p-4 rounded-lg max-h-64 overflow-y-auto prose prose-invert prose-sm">
                    <pre className="whitespace-pre-wrap text-sm">
                      {selectedApp.resume_markdown}
                    </pre>
                  </div>
                </div>
              )}

              {/* Status Update */}
              <div className="flex gap-4">
                <button
                  onClick={() => updateStatus(selectedApp.id, "accepted")}
                  className="flex-1 px-6 py-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg transition-all duration-200"
                >
                  Accept
                </button>
                <button
                  onClick={() => updateStatus(selectedApp.id, "waitlisted")}
                  className="flex-1 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-all duration-200"
                >
                  Waitlist
                </button>
                <button
                  onClick={() => updateStatus(selectedApp.id, "rejected")}
                  className="flex-1 px-6 py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-all duration-200"
                >
                  Reject
                </button>
                <button
                  onClick={() => updateStatus(selectedApp.id, "pending")}
                  className="flex-1 px-6 py-3 bg-yellow-600 hover:bg-yellow-700 text-white font-semibold rounded-lg transition-all duration-200"
                >
                  Pending
                </button>
              </div>

              <div className="mt-6 pt-6 border-t border-[#294536] space-y-3">
                {removeError && (
                  <p className="text-sm text-red-400">{removeError}</p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRemoveError("");
                    setConfirmRemove(true);
                  }}
                  className="w-full px-6 py-3 bg-red-900/60 hover:bg-red-700 text-white font-semibold rounded-lg transition-all duration-200"
                >
                  Remove applicant & login
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmRemoveDialog
        open={confirmRemove && !!selectedApp}
        title={`Remove ${
          [selectedApp?.first_name, selectedApp?.last_name].filter(Boolean).join(" ") ||
          selectedApp?.email ||
          "this applicant"
        }?`}
        description={
          "Are you sure you want to remove this person?\n\n" +
          "This permanently deletes their application and their login account in Authentication. They will need to sign up again to reapply."
        }
        confirmLabel="Remove permanently"
        busy={removing}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={removeApplicant}
      />
    </div>
  );
}
