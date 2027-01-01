import { useState } from "react";
import styled from "styled-components";
import Alert from "../ui/Alert.jsx";
import Button from "../ui/Button.jsx";
import Modal from "../ui/Modal.jsx";
import { getInviteErrors } from "../../utils/inviteErrors.js";

const Form = styled.form`
  display: grid;
  gap: 16px;
`;

const Field = styled.label`
  display: grid;
  gap: 6px;
  font-size: 0.9rem;
  color: #374151;
`;

const inputStyles = `
  padding: 10px 12px;
  border-radius: 6px;
  background: #ffffff;
  font: inherit;
`;

const Input = styled.input`
  ${inputStyles}
  border: 1px solid ${({ $invalid }) => ($invalid ? "#dc2626" : "#d1d5db")};
`;

const Select = styled.select`
  ${inputStyles}
  border: 1px solid ${({ $invalid }) => ($invalid ? "#dc2626" : "#d1d5db")};
`;

const FieldError = styled.span`
  color: #dc2626;
  font-size: 0.8rem;
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 12px;
`;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate({ email, roleId }) {
  const errors = {};

  if (!email.trim()) {
    errors.email = "Enter the email address.";
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = "Enter a valid email address.";
  }

  if (!roleId) {
    errors.roleId = "Select a role.";
  }

  return errors;
}

// onSubmit({ email, roleId }) must return a promise. If it fails, its message is shown here.
function InviteEmployeeModal({ roles, onClose, onSubmit }) {
  const [values, setValues] = useState({
    email: "",
    roleId: roles.find((role) => role.name === "Viewer")?.id ?? roles[0]?.id ?? "",
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setSubmitError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const foundErrors = validate(values);
    setErrors(foundErrors);
    if (Object.keys(foundErrors).length > 0) return;

    setSubmitting(true);
    try {
      await onSubmit({ email: values.email.trim().toLowerCase(), roleId: values.roleId });
      onClose();
    } catch (error) {
      const { fieldErrors, message } = getInviteErrors(error);

      setErrors(fieldErrors);
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open title="Invite employee" onClose={onClose}>
      <Form onSubmit={handleSubmit} noValidate>
        {submitError && <Alert tone="error">{submitError}</Alert>}

        <Field>
          <span>Email address</span>
          <Input
            name="email"
            type="email"
            value={values.email}
            onChange={handleChange}
            placeholder="name@company.com"
            autoComplete="off"
            aria-invalid={Boolean(errors.email)}
            $invalid={Boolean(errors.email)}
            autoFocus
          />
          {errors.email && <FieldError>{errors.email}</FieldError>}
        </Field>

        <Field>
          <span>Role</span>
          <Select
            name="roleId"
            value={values.roleId}
            onChange={handleChange}
            aria-invalid={Boolean(errors.roleId)}
            $invalid={Boolean(errors.roleId)}
          >
            <option value="" disabled>
              Select a role
            </option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
          {errors.roleId && <FieldError>{errors.roleId}</FieldError>}
        </Field>

        <Actions>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating..." : "Create invitation"}
          </Button>
        </Actions>
      </Form>
    </Modal>
  );
}

export default InviteEmployeeModal;