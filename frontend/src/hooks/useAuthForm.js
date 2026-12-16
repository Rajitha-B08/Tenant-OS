import { useState } from 'react';

export default function useAuthForm({ initialValues, validators, onSubmit }) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateField = (name, allValues) =>
    validators[name] ? validators[name](allValues[name], allValues) : '';

  const handleChange = (event) => {
    const { name, value } = event.target;
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    if (submitError) setSubmitError('');

    // Re-check fields the user has already visited (e.g. confirm password after editing password).
    setErrors((prev) => {
      const next = { ...prev };
      Object.keys(touched).forEach((field) => {
        if (touched[field]) next[field] = validateField(field, nextValues);
      });
      return next;
    });
  };

  const handleBlur = (event) => {
    const { name } = event.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    setErrors((prev) => ({ ...prev, [name]: validateField(name, values) }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;

    const nextErrors = {};
    const allTouched = {};
    Object.keys(validators).forEach((field) => {
      allTouched[field] = true;
      nextErrors[field] = validateField(field, values);
    });
    setTouched(allTouched);
    setErrors(nextErrors);

    const firstInvalid = Object.keys(nextErrors).find((field) => nextErrors[field]);
    if (firstInvalid) {
      formElement.elements[firstInvalid]?.focus();
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    try {
      await onSubmit(values);
    } catch (err) {
      if (err?.fieldErrors) {
        // The server rejected specific fields (e.g. email already registered).
        setErrors((prev) => ({ ...prev, ...err.fieldErrors }));
        const firstField = Object.keys(err.fieldErrors)[0];
        formElement.elements[firstField]?.focus();
      } else {
        setSubmitError(err?.message || 'Something went wrong. Try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    values,
    errors,
    submitError,
    isSubmitting,
    handleChange,
    handleBlur,
    handleSubmit,
  };
}