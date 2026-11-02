# create-baton

Create a command line application built on [Baton](https://github.com/laravel/baton), ready for a person, a CI job, or an AI agent to run:

```sh
npm create @laravel/baton my-cli
```

The scaffolder will ask for your CLI's name, where to put it, and a one-line description, then offer to install its dependencies and initialize a git repository. Every question has a flag, so you may also run it headlessly:

```sh
npm create @laravel/baton my-cli -- --install --git --json
```

Your new CLI comes with a `hello` command to start from, shell completions, Baton's help screen, and suggestions for mistyped commands. To learn what you can build with it, see the [Baton documentation](https://github.com/laravel/baton#readme).

## License

create-baton is open-sourced software licensed under the [MIT license](LICENSE.md).
