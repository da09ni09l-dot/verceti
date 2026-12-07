"use client";

import { deleteVacationRequest } from "./actions";

export default function DeleteVacationButton({ id }: { id: string }) {
  return (
    <form
      action={deleteVacationRequest}
      onSubmit={(event) => {
        if (!window.confirm("Видалити цю заяву на відпустку? Цю дію неможливо скасувати.")) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button className="btn secondary" type="submit">Видалити</button>
    </form>
  );
}
