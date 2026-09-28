# create-nib

Create a command line application built on [nib](https://github.com/laravel/nib), ready for a person, a CI job, or an AI agent to run:

```sh
npm create @laravel/nib my-cli
```

The scaffolder will ask for your CLI's name, where to put it, and a one-line description, then offer to install its dependencies and initialize a git repository. Every question has a flag, so you may also run it headlessly:

```sh
npm create @laravel/nib my-cli -- --install --git --json
```

Your new CLI comes with a `hello` command to start from, shell completions, nib's help screen, and suggestions for mistyped commands. To learn what you can build with it, see the [nib documentation](https://github.com/laravel/nib#readme).

## License

create-nib is open-sourced software licensed under the [MIT license](LICENSE.md).
